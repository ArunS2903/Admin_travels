# Travels Admin

The admin web application for the Travels platform. React + Vite + Tailwind +
React Router + Axios.

It never touches MongoDB directly. Everything goes through the existing backend
under `/api/v1/admin/*`, so the panel, the REST API and the Flutter customer app
all read and write the one database — a change made here is live for the mobile
app immediately.

---

## What is built

| Area | Status |
| --- | --- |
| Admin login (username **or** email) | Done |
| Create account + email OTP verification | Done |
| Forgot / reset password via OTP | Done |
| Protected routes, session refresh, logout | Done |
| Dashboard (revenue, bookings, fleet availability, drivers, customers, recent bookings) | Done |
| Sidebar navigation and responsive shell | Done |
| **Vehicles** - full CRUD, photos, cover image, reordering | **Done** |
| **Vehicle availability counts** - available / booked / under maintenance | **Done** |
| **Driver Collection** - full CRUD, Driver ID, licence, vehicle assignment | **Done** |
| **Bookings** - list with filters, search, pagination; detail page | **Done** |
| **Driver allocation** - put a driver on a booking, SMS the customer | **Done** |
| **Payments** - verify, reject, collect cash; backend API done | **API done** |
| **Booking status + SMS** - every status change texts the customer | **Done** |
| **Admin Users** - email invitations, approve / block / delete, roles | **Done** |
| **Customer sign-in statistics** on the dashboard | **Done** |
| **Customers** - the register, booking totals, block / unblock, Excel export | **Done** |
| **Activity Logs** - active-customer counts, daily chart, the log, Excel export | **Done** |
| **Admin activity log** - the audit trail, on Admin Users | **Done** |
| **Admin mobile numbers** - optional at sign-up, editable in the panel | **Done** |

> **Payment actions are backend-only so far.** `verify`, `reject` and `collect`
> are implemented, tested and documented below; the buttons that call them from
> the booking detail page are the next pass. The page already shows the payment
> status, the amount and the customer's reference.

---

## Vehicle hire, bookings and payments

A booking is a **vehicle hire**: a customer picks one specific car and a date
range, and the total comes from that car's daily rate. The older
point-to-point, per-kilometre *trip* booking is read-only history, told apart by
`bookingType` (`hire` / `trip`).

### How a vehicle cannot be let twice

The hard part of a hire system is not pricing, it is concurrency. Two customers
tapping Confirm on the last available car at the same moment will both read
"free" and both write, and the car goes out twice.

A range overlap cannot be expressed as a unique index. One day can. So a hire
claims one row per day in `vehicleholds`, under a unique `(vehicleId, day)`
index, **before** the booking is written. The second insert fails with a
duplicate key and that customer is told which dates went. MongoDB decides the
winner, with no transaction needed — which matters, because transactions need a
replica set and this project also runs against a standalone `mongod` in
development. A guarantee that only holds in production is not a guarantee.

Day granularity is deliberate: a car returned on the 15th is not re-let on the
15th, so two hires never share a day. The start day is held up to but not
including the end day, so the handover day is free for the next hire.

It pays for itself twice over — "which dates are taken" becomes one indexed read
rather than a range scan over bookings, which is what the date picker needs.

### Available or Booked

Two different questions, and conflating them is the easy mistake:

| Question | Answered by |
| --- | --- |
| Is this car free on *these dates*? | `vehicleholds` — what a booking is checked against |
| Is this car committed to *anybody*? | `Vehicle.availabilityStatus` — what the fleet list and dashboard count |

So a car hired for next month reads as **Booked** today, which is what an admin
expects to see the moment a customer books it, while someone shopping for next
week is still offered it. `availabilityStatus` is derived and recomputed on
every booking, cancellation and completion; `under_maintenance` is never
overwritten, because an admin put the car in the workshop and a booking
finishing does not take it out again.

Being derived, it can drift — a crash between writing a booking and syncing the
flag would leave a committed car reading Available. Rather than pretend that
cannot happen, `POST /admin/bookings/reconcile-availability` recomputes every
vehicle from its live bookings.

### Payment verification

The customer picks **GPay** or **Cash on Travel**.

GPay uses Razorpay Checkout with UPI enabled. After checkout, the backend
validates Razorpay's signature and independently fetches the payment; only a
captured payment for the booking's exact amount is marked Paid. Provider keys
are configured on the backend, and the secret is never sent to the app.

```
GPay:          Checkout -> server verifies captured payment -> Paid
Cash on Travel: Travel Completed -> customer taps Confirm Paid -> Paid
```

Cash confirmation is available only after the backend booking status reaches
Completed. Both paths are recorded in `payment.history`; legacy direct-UPI
bookings can still be manually verified from the admin panel.

### Driver allocation

A booking is created with no driver on it. Allocating one is a deliberate admin
action on the booking detail page, and it does four things in one step:

1. snapshots the driver onto the booking — name, mobile number, the printable
   `DRV-xxxx` code, the plate the customer should look for
2. moves the booking to **Driver Assigned**, taking the legal intermediate hop
   through Confirmed if it was still Pending
3. **texts the customer** the driver's name and mobile number
4. writes an audit entry naming which admin decided it

```http
POST /admin/bookings/:bookingId/driver
{ "driverId": "507f...", "note": "Regular driver for this customer" }
```

The response reports whether the SMS actually went:

```json
{
  "data": {
    "booking": { "...": "the updated booking, admin shape" },
    "allowedTransitions": ["Driver Arrived", "In Progress", "Cancelled"],
    "sms": { "sent": true, "to": "+919876543210", "error": null }
  }
}
```

A failed text is **not** a failed allocation — the driver is on the booking and
the customer can see them in the app — so it is reported rather than thrown, and
the panel tells the operator to ring the customer instead. The outcome is also
stored on the booking as `driver.smsTo` / `smsSentAt` / `smsError`, which is what
lets "nobody called me" be answered later.

#### Why allocation is not part of the status endpoint

`PATCH /admin/bookings/:id/status` **cannot** write a driver, and the panel
disables `Driver Assigned` in its status menu. Moving a booking to that status
without naming a driver would leave the customer app saying a driver is on the
way with nobody to show them, which is the one state it cannot render honestly.
So the status change is a *consequence* of an allocation, never the other way
round.

#### Who can be allocated

`GET /admin/bookings/:bookingId/drivers` returns the whole active roster, each
entry marked `isAvailable` with `unavailableReasons` beside it. Every driver is
listed even when they cannot be chosen, because an operator who cannot find a
name assumes the record is missing and goes looking for it — "already on
TX-000042" answers the question the absence would have raised.

Refused outright: a driver who has left, a suspended driver, and an **expired
licence**. The last is a refusal rather than a warning, because allocating is
the panel's record that the operator sent that driver out.

Refused for *these dates*: a driver already on another live booking whose hire
period overlaps. The comparison is day-level and excludes touching endpoints, the
same way a vehicle's days are held — a driver handing a car back on the 15th can
take another out on the 15th.

Off duty is **not** a refusal. An operator may be rostering ahead for a hire
that starts next week.

#### Taking a driver back off

```http
DELETE /admin/bookings/:bookingId/driver
{ "reason": "Called in sick" }
```

Winds **Driver Assigned** back to Confirmed; a booking further along keeps its
status, because the car did go out and rewriting history to say otherwise would
be a lie the timeline would then have to explain.

No SMS is sent. "Your driver has been unassigned" is alarming and actionable by
nobody; the customer sees the status change in the app, and the next allocation
texts them the replacement — which is the message worth their phone buzzing.

#### What the customer sees

Every booking carries `driverAllocationStatus` — `"Not Allocated"` or
`"Allocated"` — on every response, allocated or not. Both it and the
`driverAllocation` block are **derived** from the driver snapshot rather than
stored, so there is no second copy of the truth to drift. The customer app shows
it as a field with two states on the Booked Details screen, which is why the
unallocated case has to read correctly too.

### Notifications

Two audiences, two collections — the same split as `ActivityLog` vs
`AdminAuditLog`, for the same reason:

- **The customer** gets an in-app record, a push, and — for a booking
  confirmation, a confirmed payment or a cancellation — an **SMS** to their
  registered number. Only those three events get a text: it costs money on every
  send and arrives whether they want it or not. Delivery is recorded on the row
  (`smsTo`, `smsSentAt`, `smsError`) so "I never got a message" can be answered.
- **The admins** get `adminnotifications`, carrying the booking details the
  brief asks for: customer name and number, the vehicle and plate, the hire
  period, the amount and the payment method. Read state is **per admin**, so the
  first person in each morning does not silently clear the overnight queue for
  everyone else. `actionRequired` separates "your queue" from "things that
  happened".

An admin access token is also accepted on the Socket.IO handshake and joins
`admin:all`, so an open panel sees a new booking land without polling. Admins
receive `toAdminJSON()`; customers receive `toPublicJSON()`. The two payloads
are built separately so the wider shape cannot reach the room not entitled to
it.

### API

Customer-facing (see [../docs/API.md](../docs/API.md) for the full shapes):

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/vehicles?availableFrom&availableTo` | The fleet, narrowed to cars free for a period |
| GET | `/vehicles/:id` | One vehicle with its full photo set |
| GET | `/vehicles/:id/availability` | Which days are taken, for a date picker |
| POST | `/bookings/quote` | What a hire would cost, and whether it is free |
| POST | `/bookings` | Create the hire (claims the days, then writes) |
| POST | `/bookings/:id/payment/order` | Create or reuse a Razorpay order for GPay |
| POST | `/bookings/:id/payment/verify` | Server-verify a captured Razorpay payment |
| POST | `/bookings/:id/payment/confirm-cash` | Customer confirms cash after travel is Completed |

Admin:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/bookings` | List with filters, search, sorting, pagination |
| GET | `/admin/bookings/summary` | Status counts, money collected and outstanding |
| GET | `/admin/bookings/options` | Status vocabularies and the allowed transitions |
| GET | `/admin/bookings/:id` | One booking, plus the live vehicle |
| PATCH | `/admin/bookings/:id/status` | Change status, validated against the transition map. Cannot write a driver. |
| GET | `/admin/bookings/:id/drivers` | Who can take this booking, and why the others cannot |
| POST | `/admin/bookings/:id/driver` | Allocate a driver -> **Driver Assigned** + SMS to the customer |
| DELETE | `/admin/bookings/:id/driver` | Take the driver back off |
| POST | `/admin/bookings/:id/payment/verify` | Manually verify a legacy direct-UPI payment |
| POST | `/admin/bookings/:id/payment/reject` | Reference did not match -> back to Pending |
| POST | `/admin/bookings/:id/payment/collect` | Cash taken on arrival -> **Paid** |
| GET | `/admin/bookings/vehicle/:id/calendar` | Which days are held, and by which booking |
| POST | `/admin/bookings/reconcile-availability` | Repair drifted availability flags |
| GET | `/admin/notifications` | The feed, newest first |
| GET | `/admin/notifications/unread-count` | Drives the sidebar badge |
| POST | `/admin/notifications/read-all` | Mark everything read for this admin |
| POST | `/admin/notifications/:id/read` | Mark one read |

The status menu offers exactly what `statusTransitions` from
`/admin/bookings/options` allows, rather than offering everything and being
refused: a Pending booking can only become Confirmed or Cancelled.
`Driver Assigned` is listed but disabled, because allocating a driver is what
writes it — see [Driver allocation](#driver-allocation).

`/admin/bookings` also takes `driverAllocated=true|false`, which is the filter
the Bookings page opens with: *which bookings still need a driver*. It is a
question about `driver`, not about status — a booking can be Confirmed with
nobody allocated and In Progress with somebody — so it is a filter of its own
rather than a status search. `summary` carries the matching count as
`bookings.awaitingDriver`.

### Configuration

```bash
# backend/.env - use test keys in development and live keys in production.
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
```

Leave either Razorpay value empty and GPay disappears from the app. The secret
must remain in the backend environment. `npm run seed` now also creates four
hireable vehicles; without at least one, there is nothing to hire and the
booking flow cannot be exercised at all.

### Testing it

| Step | Expected |
| --- | --- |
| Quote a car for the 12th to the 15th | 3 days, rate x 3, plus the deposit |
| Quote the same day out and back | 1 day — any part of a day is a day |
| Return 10 minutes late | Still 3 days; a 15-minute grace is forgiven |
| Return an hour late | 4 days |
| Book it | Vehicle flips to Booked; 3 day-holds appear |
| Book the same car for the same dates | Refused, naming the clashing dates |
| Book it for dates overlapping by one day | Refused |
| Book it starting on the return day | Accepted — the handover day is free |
| Two customers submit at the same instant | Exactly one wins, one gets a 409 |
| Submit the same `idempotencyKey` twice | 200 with the original booking, not a second one |
| Book a car under maintenance | Refused, whatever the dates |
| Book a car with no daily rate | Refused as unpriced |
| Choose GPay without Razorpay credentials | GPay is not offered at all |
| Pay through Razorpay UPI checkout | Backend checks signature and captured payment; then Paid |
| Send an invalid or mismatched payment callback | Refused; status stays Pending |
| Confirm cash before travel is Completed | Refused |
| Confirm cash after travel is Completed | Paid, with customer confirmation in payment history |
| Confirm a payment twice | Refused |
| Cash booking, admin records collection | Paid, with `collectedAt` |
| Mark a GPay booking cash-collected | Refused |
| Move Pending straight to Completed | Refused; Pending -> Confirmed only |
| Complete a hire | Holds released; `finalFare` set |
| Cancel before the hire starts | No fee; holds released; car back on the market |
| Cancel a booking that was never paid | Payment stays Pending, **not** Refunded |
| Corrupt a vehicle's availability flag, then reconcile | Flag corrected |
| Check another customer's booking | 404, same as one that does not exist |
| Call `/admin/bookings` with a customer token | 401 |

---

## How many vehicles are available

Three places answer it, all from the same aggregation:

- The **dashboard** leads with "Available vehicles", read as *4 of 11 in the
  fleet* — the total on its own answers nothing useful to somebody taking a
  call. Under it, a **Fleet availability** card splits the fleet into
  Available / Booked / Under maintenance / Hidden from app.
- The **vehicle list** repeats those four counts above the table, so the page
  where you change a status also tells you what the statuses add up to.
- `GET /admin/vehicles/summary` returns the figures on their own.

The counts deliberately **do not follow the filters**. "6 available" is a fact
about the fleet; recomputing it from the current page of results would make it
drop to 0 the moment somebody searched for a plate.

Two availability numbers are reported and they are not the same:

| Field | Means |
| --- | --- |
| `available` | Every vehicle marked available |
| `availableInApp` | Those a customer could actually book — available **and** visible in the app |

A vehicle marked available but hidden from the customer app counts in the first
and not the second. Reporting only one would make the other look like a bug.

The aggregation lives on the model as `Vehicle.availabilityCounts()`, not in a
controller, because the dashboard and the vehicle list both need it — and two
aggregations that were meant to agree are two aggregations that will one day
disagree.

Each vehicle's own status shows in the list's **Status** column as Available,
Booked or Under maintenance, as a badge with a coloured dot. The dot is not
decoration: the badge tones are distinguishable to most people but not to all,
and a column that is scanned rather than read wants a second, shape-based cue.

---

## Driver Collection

The roster: who drives, the **Driver ID** dispatch reads over the phone, and
which car they take out.

### Why a separate collection

`Booking.driver` already stores a driver, but as a **snapshot** — the name,
phone and plate as they were when that trip was assigned, frozen so the booking
can still explain itself years later. That is the right shape for a booking and
the wrong shape for a roster: there is nowhere to record a licence, nowhere to
mark somebody off duty, and a driver who has not driven yet does not exist at
all.

So `Driver` is a new collection and `Booking.driver` keeps copying what it needs
at assignment time. Nothing in the booking flow changes, and deleting a driver
does not rewrite the history of trips they drove.

### The Driver ID

Leave the field blank and the next code in the sequence is assigned —
`DRV-0001`, `DRV-0002`. Or type your own, a payroll number say; it is uppercased
and stripped of spaces.

Uniqueness is enforced on a **punctuation-free key**, not on what is displayed.
`DRV-0002` and `DRV0002` are the same code read aloud, so the second is refused
as a duplicate rather than becoming a near-identical second record — the same
hazard the registration plate rules already guard against. The difference is
that a plate is *stored* stripped, which a plate can afford; a generated
`DRV0007` is harder to read back than `DRV-0007`, so the display form is kept
and the comparison key derived. Searching finds either form.

The create form previews the next code in its placeholder. That is a preview,
not a reservation: two admins with the form open see the same suggestion, and
whoever saves second is told the code is taken and can clear the field for a
fresh one. Reserving it would burn a number every time somebody opened the form
and walked away.

### Fields

Driver ID, full name, mobile number (unique, E.164), alternate number, email
(optional, unique), licence number (unique) and expiry, date of birth, years of
experience, status (available / on trip / off duty / suspended), assigned
vehicle, city, address, joining date, emergency contact, internal notes, and an
"still employed" toggle.

Mobile numbers go through the same normaliser the customer app uses, so
`9876543210`, `+91 98765 43210` and `098765 43210` all reach one record. Licence
numbers are normalised like a plate — uppercase, no spaces or hyphens.

`status` and the employed toggle are deliberately separate: off duty today is
not the same as having left the company. The available count only counts
drivers who are both available **and** still employed.

### Assigning a vehicle

Optional, and it does **not** change the vehicle's availability. A rostered
driver does not mean the car is out on hire, so availability stays something the
admin sets explicitly on the vehicle.

The roster shows the assigned car's own Available / Booked badge next to its
plate, which is the point of the column: a dispatcher looking for somebody to
send needs to know in one glance whether the driver is free *and* whether their
car is.

### Clearing a field

On **create** a blank optional field means "not given". On **edit** it means
"clear this" — otherwise an operator who empties the licence expiry box and
saves would silently keep the old date.

Clearing an email **unsets** the field rather than storing null. The unique
index on it is sparse, which skips documents where the key is *missing* and not
ones where it is null; storing null on two drivers would fail the second save
with a duplicate-key error on a field neither of them has.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/drivers` | List with filters, search, sorting, pagination |
| GET | `/admin/drivers/summary` | Roster counts by status |
| GET | `/admin/drivers/options` | Statuses, the next Driver ID, and the fleet |
| GET | `/admin/drivers/:id` | One driver |
| POST | `/admin/drivers` | Create (JSON; a blank Driver ID is generated) |
| PUT | `/admin/drivers/:id` | Update (JSON, partial) |
| PATCH | `/admin/drivers/:id/status` | Change duty status |
| DELETE | `/admin/drivers/:id` | Remove the roster entry, not trip history |

The path carries the Mongo id, and the param is `:id` rather than `:driverId`
precisely because `driverId` already means the printable code on this resource.

Nothing here is customer-facing: the roster is personal data — licences, phone
numbers, addresses — and the whole subtree requires an admin session.

### Testing it

| Step | Expected |
| --- | --- |
| Save a driver with the ID blank | Assigned `DRV-0001` |
| Save another with the ID blank | Assigned `DRV-0002` |
| Enter `DRV-0003` by hand, then save one blank | The generated one skips to `DRV-0004` |
| Enter `drv 0002` as a new Driver ID | Refused; the message names whose record holds it |
| Enter `DRV0002` as a new Driver ID | Refused too — same code, different punctuation |
| Search `drv0002` | Finds `DRV-0002` |
| Enter `9876543210` as the mobile | Stored as `+919876543210` |
| Reuse that number on another driver | Refused as a duplicate |
| Enter `tn-14 2019 0001234` as the licence | Stored as `TN1420190001234` |
| Enter `12` as the emergency contact number | Refused, highlighting that field, not the main number |
| Set a licence expiry in the past | The roster flags it in red |
| Assign a booked vehicle | Saved; the vehicle stays Booked |
| Empty the city box and save | The city is cleared |
| Empty the licence expiry and save | The date is cleared |
| Set an email, then clear it and save | Field unset; another driver with no email still saves |
| Untick "Still employed" | Still listed, but out of the available count |
| Tick "Only drivers with no vehicle assigned" | Narrows to unassigned drivers |
| Delete a driver | Roster entry gone; their past bookings still name them |

---

## Vehicles

The fleet module manages individual vehicles - a car with a registration plate,
not a bookable category.

### Why a separate collection

The backend already had `VehicleType` (Mini, Sedan, SUV), which is what
`FareRule` prices and what the Flutter app lists. A registration number and a
set of photographs belong to **one physical car**, of which a category may have
many. Putting both in one document would mean either a category with a single
plate, or a plate shared across a fleet.

So `Vehicle` is a new collection with a `vehicleTypeId` pointing at the
category it serves. `VehicleType` and `FareRule` are untouched, the taxi fare
logic is unchanged, and no customer-facing response field was altered or
removed - see [../docs/CUSTOMER_APP_CHANGES.md](../docs/CUSTOMER_APP_CHANGES.md).

### Fields

Name, brand, model, year, category (car / SUV / van / bus / bike / tempo),
registration number (unique), seating capacity, fuel type, transmission,
description, features, price per day, price per km (optional), security deposit
(optional), availability (available / booked / under maintenance), and up to
five photos.

Registration numbers are normalised to uppercase with spaces and hyphens
stripped, so `tn 01 ab 1234`, `TN-01-AB-1234` and `TN01AB1234` cannot become
three separate vehicles.

### Photos

Five per vehicle, 5 MB each, JPG / PNG / WEBP only. One is the cover, they can
be reordered, and any can be deleted.

The limit is enforced in **three** places, and none is redundant:

1. **The browser** warns before a 12 MB file is uploaded and refused.
2. **multer** rejects an oversized or over-numerous request before the route
   handler runs, so a nine-photo post is stopped without being buffered.
3. **The controller** compares the upload against what the vehicle already has,
   which is the only check that can stop five separate two-photo uploads
   reaching ten.

The server also verifies each file's **magic bytes**, not just its declared
MIME type. A MIME type is client-supplied and trivially spoofed; without this
check, an HTML or SVG payload posted as `image/png` would be served back from
our own origin, which is a stored-XSS vector. A test suite posts HTML, SVG and
PHP payloads declared as images and asserts each is refused.

Creating and editing handle photos differently, deliberately:

- **Creating** holds them in browser memory and posts them with the vehicle as
  one multipart request, so abandoning the form leaves no half-made vehicle.
- **Editing** makes each photo action its own immediate API call, and the
  server's response replaces local state - so the displayed order is always the
  server's, never an optimistic guess that could drift from it.

If an image upload succeeds but the vehicle save then fails, the uploaded image
assets are deleted again, avoiding orphaned database records or provider files.

### Storage

Vehicle images are stored in MongoDB and served by the API, so new uploads do
not create files under `backend/uploads`. Deletion still cleans up images
created by older storage configurations.

### API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/vehicles` | List with filters, search, sorting, pagination |
| GET | `/admin/vehicles/options` | Enum values, categories and the image limits |
| GET | `/admin/vehicles/summary` | How many are available, booked, under maintenance |
| GET | `/admin/vehicles/:id` | One vehicle |
| POST | `/admin/vehicles` | Create (multipart, photos on the `images` field) |
| PUT | `/admin/vehicles/:id` | Update (JSON, partial) |
| PATCH | `/admin/vehicles/:id/availability` | Change availability |
| DELETE | `/admin/vehicles/:id` | Delete the vehicle and its photos |
| POST | `/admin/vehicles/:id/images` | Append photos |
| PATCH | `/admin/vehicles/:id/images/reorder` | Reorder (send every id) |
| PATCH | `/admin/vehicles/:id/images/:imageId/primary` | Set the cover |
| DELETE | `/admin/vehicles/:id/images/:imageId` | Delete one photo |

Customer-facing, added at the same time: `GET /vehicles` and
`GET /vehicles/:id` (both public), plus the additive `fleet`, `gallery` and
`coverImageUrl` keys on the existing `GET /vehicles/types`.

### Testing it

| Step | Expected |
| --- | --- |
| Add a vehicle with 3 photos | Created; the first photo is the cover |
| Enter `tn 01 ab 1234` as the plate | Stored as `TN01AB1234` |
| Add the same plate as `TN-01-AB-1234` | Refused as a duplicate |
| Add 3 more photos to a vehicle that has 3 | Refused, saying 2 more are allowed |
| Add exactly 2 more | Accepted; the vehicle now has 5 |
| Try to add a 6th | Refused |
| Pick 6 photos at once in the form | The browser skips the overflow and says so |
| Upload a .gif | Refused |
| Rename a .txt to .png and upload it | Refused by the magic-byte check |
| Upload a 6 MB photo | Refused |
| Click the star on a photo | It becomes the cover |
| Delete the cover photo | Another is promoted automatically |
| Use the arrows to reorder | The new order survives a reload |
| Delete the vehicle | Its photo assets are removed from storage too |
| Search a partial plate, e.g. `AB12` | Matches |
| Untick "Visible in the customer app" | Public `GET /vehicles/:id` 404s; the admin still sees it |

---

## Customers and Activity Logs

Two pages over the same data, answering different questions. **Customers** is
the register - who has signed up, how to reach them, what they have booked.
**Activity Logs** is usage - who is still opening the app, and what they did.

### "Active" means two things, and both are shown

This is the single most important thing to understand about these pages, and
the thing most likely to be mistaken for a bug.

| Figure | What it counts | Where it comes from |
| --- | --- | --- |
| **Active accounts** | Accounts that are not blocked | `customers.status` |
| **Active in 7 / 30 days** | Accounts that have actually signed in recently | `customers.lastLoginAt` |
| **Active customers** (chart) | Distinct customers seen in the log that day | `activitylogs` |

A blocked customer can still be "active in 7 days"; a customer who registered a
year ago and never came back is still an "active account". Keeping them
separate is the point - collapsing them into one "active customers" number
would be wrong whichever definition won.

The cards count from `lastLoginAt` rather than from the log on purpose. The log
is **best-effort**: a failed write never fails a customer's request, and old
rows are prunable, so a headline count taken from it would drift downward over
time. The chart's active line has to be log-derived, because `lastLoginAt`
remembers only the most recent sign-in and cannot reconstruct a past day. Both
bases are stated on screen.

### The summary strip does not follow the filter

On **Customers**, the tiles count the whole register even while the table is
filtered: they answer "how many customers do we have", and a strip that moved
with the filter would only report the filter back at the reader. How many rows
matched is on the line under the filters and in the pager.

On **Activity Logs**, the badges under the log filters do the opposite - they
describe the filtered result set ("of these 412 rows, 300 are sign-ins"), and
say so. A filtered table under unfiltered breakdowns would not add up.

### Two separate logs

| Collection | What it holds | Who can read it |
| --- | --- | --- |
| `activitylogs` | What customers do in the app | Any signed-in admin |
| `adminauditlogs` | What admins do in the panel | Super admin only |

They are separate collections rather than one filtered table for two reasons:
the Activity Logs page is about customer usage and would be noisy with staff
actions, and an audit trail of privileged actions wants different retention
from analytics data. The admin trail is rendered at the bottom of **Admin
Users**, where its super-admin guard already applies.

Nothing updates or deletes an audit row, and the page has no action column: a
trail that can be corrected from the screen it describes is not a trail. Each
row carries a copy of the admin's name, so an action still has an author after
that author's account is deleted - the same reason a customer activity row
keeps the customer's name and number.

### What customer actions are recorded

`register`, `login`, `logout`, `booking_created`, `booking_cancelled`,
`profile_updated`, `password_changed` - written from the customer-facing
controllers through `services/activityLog.service.js`, which swallows its own
errors so a log write can never fail a booking.

Metadata is passed through a redactor that drops any key whose name looks like
a secret, so a careless call site cannot put a password, an OTP code or a token
into the database. A profile update records *which* fields changed, never their
new values - otherwise the row would carry the customer's new phone number and
email address.

### Blocking a customer

Blocking bumps `tokenVersion` **and** revokes the account's refresh tokens. The
first stops the access token it is holding from verifying on its next request
rather than at the end of its fifteen minutes; the second stops the app quietly
minting a new one. Without both, a blocked customer could keep booking.

Blocking is **not** restricted to a super admin. An ordinary admin fielding
calls is the person who needs it, and every use is written to the audit trail
with their name, their IP and the reason they gave.

Reactivating a customer also withdraws a pending deletion request, which is why
that is a deliberate action rather than a side effect of anything else.

### The admin mobile number

Admin accounts had no phone field: an admin signs in with a username or an
email address, and nothing is ever sent to them by SMS. One was added, because
"who do I ring about this booking" is a real question and the panel could not
answer it.

It is deliberately **a contact detail, not a credential**:

- **Optional.** Demanding one to create an account would block a colleague who
  only has a desk phone. Existing accounts keep working with none.
- **Not verified, and not claimed to be.** No code is sent to it and no sign-in
  path uses it, so the column is headed "Mobile" rather than implying it has
  been proven.
- **Not unique.** Two colleagues sharing an office number is not a conflict
  worth refusing, so there is no index on it.
- **Editable on one's own row,** unlike status and role, which a super admin
  may never apply to themselves. Changing a number is not a privilege change -
  but it is still audited, since that number is how someone would be reached.

Stored in E.164 (`+919876543210`) to match the customer's, so one person can
read both collections without translating between formats. Spaces, dashes and
brackets are stripped - that is how a number is pasted out of a contact list -
but a missing country code is an error rather than a guess, because guessing
one would quietly store an unreachable number.

### API

| Method | Path | Purpose | Role |
| --- | --- | --- | --- |
| GET | `/admin/customers` | The register: search, status, usage filters, sorting, pagination | Admin |
| GET | `/admin/customers/:id` | One customer with bookings, addresses and activity | Admin |
| GET | `/admin/customers/:id/activity` | That customer's log | Admin |
| PATCH | `/admin/customers/:id/status` | Block (`suspended`) or unblock (`active`) | Admin |
| GET | `/admin/activity` | The customer activity log, filtered and paged | Admin |
| GET | `/admin/activity/stats` | Active-customer cards and the `?days=` chart series | Admin |
| GET | `/admin/users/stats` | Admin account counts: active, inactive, never signed in | Super admin |
| GET | `/admin/users/audit` | The admin audit trail | Super admin |
| PATCH | `/admin/users/:id/contact` | Set (`phone`) or clear (`null`) the mobile number | Super admin |

`GET /admin/customers` takes `activeWithin=<days>` and `neverLoggedIn=true`.
They are opposites, and asking for both is rejected with
`CONTRADICTORY_FILTERS` rather than silently returning nothing - the error says
which filter to drop.

The **Active customers** table on Activity Logs is `GET /admin/customers` with
`activeWithin` and `sortBy=lastLoginAt`, not a second endpoint. One definition
of a customer row means that table and the Customers page can never disagree
about the same person.

### The chart

Two series on one axis: **active customers** and **new registrations**. Both
are counts of *people*, so they share an axis honestly. Sign-ins and bookings
are counts of *events* - one customer can produce eight in a day - and plotting
those on the same axis would make a single busy customer look like a crowd, so
they are in the tooltip instead.

The two series colours (`#1455B8`, `#C2410C`) are 25 Delta E apart under
protanopia and deuteranopia; a second blue, or blue and green, would collapse
together for a colour-blind reader. Both lines are also named in the legend and
in a "View as a table" disclosure, so identity is never carried by colour
alone. Days with no activity are zeros in the series, not gaps - otherwise a
quiet week renders as a line that skips from Monday to Friday.

### Excel export

Both pages export the **whole filtered set**, not the visible page, by
re-requesting it in batches. A spreadsheet of twenty rows out of twelve hundred
is a trap, because it looks complete. Each workbook carries a summary sheet
with the counts and the basis they were computed on.

### Testing it

| Step | Expected |
| --- | --- |
| Open Customers with no filters | Total matches the dashboard's customer count |
| Filter to "Blocked" | Table narrows; the tiles still show the whole register |
| Read the line under the filters | Says how many of the total matched |
| Search a number with brackets, e.g. `+91 (900) 000-0001` | Matches; no server error |
| Search `a.b` | Does not match `axb` |
| Filter "Never signed in" | Only accounts with no `lastLoginAt`; they show an amber badge |
| Request `?activeWithin=7&neverLoggedIn=true` by hand | 400 `CONTRADICTORY_FILTERS` |
| Sort by "Most recently active" | Customers with no sign-in sort last |
| Open a customer | Account, bookings, addresses and recent activity in one request |
| Block a customer | They are signed out of the app at once and cannot book |
| Block the same customer again | 409 `CUSTOMER_STATUS_UNCHANGED` |
| Unblock a customer who asked for deletion | The request is withdrawn with it |
| Check Admin Users as a super admin | The block appears in the audit trail with your name and IP |
| Open Activity Logs | "Active today" matches the number of customers with a sign-in since midnight |
| Switch the chart to 7 days | Seven points, including today and days with nothing |
| Hover a day | Active customers, registrations, sign-ins and bookings for it |
| Open "View as a table" | The same numbers as the chart |
| Filter the log by action | The badges under the filters describe the filtered rows |
| Click a customer name in the log | The same detail dialog as on Customers |
| Look at a log row for a deleted account | Still shows the name and number it was written with |
| Export either page while filtered | Every matching row, not just the visible page |
| Open `/admin/users/audit` as an ordinary admin | 403 `INSUFFICIENT_ROLE` |
| Open `/admin/activity` as an ordinary admin | 200 - customer usage is not restricted |
| Sign up leaving the mobile number blank | Accepted; the account has none |
| Sign up with `9876543210` | Refused, asking for the country code |
| Sign up with `+91 (987) 654-3210` | Accepted and stored as `+919876543210` |
| Click "Add a number" on your own row | Editable - a contact detail is not a privilege |
| Save a number, then empty the box and save | The number is removed |
| Save the number that is already there | 409 `ADMIN_CONTACT_UNCHANGED` |
| Check the audit trail after either | "Changed an admin mobile number", with the before and after |

---

## Prerequisites

- Node.js 18.17 or newer
- A MongoDB the backend can reach (local or Atlas)
- The backend in `../backend` running

---

## Setup

```bash
cd admin-travels
npm install
cp .env.example .env
```

`.env` holds these frontend build-time settings:

```ini
; VITE_API_BASE_URL=https://api.pptrack.io/api/v1
; VITE_APP_NAME=PP Track Travels
; VITE_GOOGLE_MAPS_API_KEY=
; VITE_PLACES_COUNTRY=in
```

> **Every `VITE_*` value is compiled into the JavaScript bundle and is therefore
> readable by anyone who loads the page.** Never put a server-side secret or
> database connection string in this file. If you configure a Google Maps
> browser key, restrict it to the required APIs and allowed web origins. All
> privileged work happens on the backend, behind the admin JWT.

### Backend variables this app depends on

Set these in `backend/.env` (see `backend/.env.example` for the full list):

```ini
# The admin origin must be allowed through CORS, or every request fails.
CORS_ORIGINS=http://localhost:3000,http://localhost:5173,http://localhost:5174
ADMIN_WEB_ORIGIN=http://localhost:5174

# Must differ from each other AND from the two customer JWT secrets.
ADMIN_JWT_ACCESS_SECRET=<48 random bytes, hex>
ADMIN_JWT_REFRESH_SECRET=<48 random bytes, hex>

# Who may create an account. EMPTY closes sign-up entirely (the safe default).
ADMIN_ALLOWED_EMAILS=you@example.com

# Used by `npm run seed:admin`.
SEED_ADMIN_NAME=Super Admin
SEED_ADMIN_EMAIL=you@example.com
SEED_ADMIN_USERNAME=superadmin
SEED_ADMIN_PASSWORD=Ch4nge!Me
```

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## Running it

Two terminals.

```bash
# Terminal 1 - backend
cd backend
npm run dev          # http://localhost:5000

# Terminal 2 - admin panel
cd admin-travels
npm run dev          # http://localhost:5174
```

Open <http://localhost:5174>. The first page is the login screen; every other
page redirects to it until you are signed in.

The dev server is pinned to port **5174** with `strictPort`, because 5173 is
already listed in the backend's `CORS_ORIGINS` for other tooling. A clash fails
loudly rather than silently moving to a port the backend would reject.

The Vite dev server proxies `/api` and `/uploads` to the backend on
`127.0.0.1:5000`. This also lets a Cloudflare Tunnel expose the admin panel:
the browser calls the tunnel's own origin, and Vite forwards the request to the
backend on the machine running Vite. Keep the backend running alongside Vite.
Do not set the browser API URL to `http://localhost:5000` for a remote user;
their browser would look for a backend on their own computer.

---

## Getting your first account

There are two routes in, and they exist for different situations.

### A. Seed script (recommended for a fresh install)

Creates an active `super_admin` directly, with no open endpoint involved.

```bash
cd backend
# fill SEED_ADMIN_* in .env first
npm run seed:admin
```

It is idempotent: re-running it promotes and unlocks the same account rather
than creating a second one. The password is **not** overwritten on a re-run
unless you ask:

```bash
npm run seed:admin -- --reset-password
```

That is also how you recover from a 15-minute lockout.

### B. Sign-up page + OTP

1. Get the address approved. Two independent doors, and it needs only one:
   - **`ADMIN_ALLOWED_EMAILS`** in the backend's `.env`, then restart. This is
     the bootstrap and the emergency door.
   - **An invitation**, issued by an existing super admin from **Admin Users →
     Create a new user**. No restart, and it records who approved whom. This is
     the normal route once anybody is in.

   With neither, sign-up is **closed** and any address is refused. That is
   deliberate: an open admin sign-up would let anyone become an operator.

   The sign-in page's **Create one** link only appears once an approved address
   is typed into the identifier field — it asks
   `POST /admin/auth/signup-eligibility` as you type. An uninvited address is
   simply not offered the link, rather than being walked through a four-field
   form and an email verification before being told no.
2. Go to <http://localhost:5174/signup> and fill the form.
3. Enter the 6-digit code.
   - With `EMAIL_PROVIDER=mock` no email is sent. The code is printed in the
     backend console **and** shown on the OTP screen in a blue development
     panel. The backend refuses to start in production with the mock provider,
     so this can never leak a live code.
   - With `EMAIL_PROVIDER=smtp` the code arrives by email.
4. What happens next depends on whether any verified admin already exists:
   - **First account** → becomes `super_admin`, status `active`, signed in
     immediately.
   - **Any later account** → status `pending`. A super_admin has to approve it
     from the Admin Users page before it can sign in.

### Managing accounts afterwards

**Admin Users** (super admins only) has two halves, kept apart on purpose. An
*invitation* is permission for an address to reach the sign-up form; an
*account* is a person who has signed up. Approving the address and approving
the account are different decisions taken at different times.

- **Create a new user** approves an email address and emails them how to
  proceed. Revoking that invitation also removes any unverified sign-up started
  under it, so withdrawing permission actually withdraws it.
- The accounts table approves a pending sign-up, blocks and unblocks, switches
  a role between admin and super admin, and deletes. Deleting re-opens that
  address's invitation, so delete means "undo the sign-up" rather than "bar
  this address forever".
- Addresses allowed by `ADMIN_ALLOWED_EMAILS` are listed read-only. They cannot
  be revoked from the panel, because they are a server setting — and a page
  that hid them would be lying by omission about who can sign up.

Nothing here can lock you out. The backend refuses to block, demote or delete
the last active super admin, and refuses to let an admin act on their own
account; the page does not offer those buttons, so the refusal is rarely
reached.

---

## Testing the sign-up, OTP and login flow

```bash
cd backend
ADMIN_ALLOWED_EMAILS=you@example.com npm run dev
```

Then, in the browser:

| Step | Expected |
| --- | --- |
| Open `/` while signed out | Redirected to `/login` |
| Sign up with an address **not** in the allow-list | "That address cannot create an account" |
| Sign up with a 7-character password | Checklist shows the unmet rule; submit is refused |
| Sign up with a valid password | OTP page, 6 boxes, countdown running |
| Type a wrong code | "That code is not correct. N attempts left." |
| Click "Resend code" before the cooldown | Button is disabled and shows the remaining time |
| Enter the right code (first account) | Straight to the dashboard as super_admin |
| Enter the right code (later account) | "Waiting for approval" |
| Log in with the **username** | Works |
| Log in with the **email** | Works (same field) |
| Log in with a wrong password | "Invalid credentials." |
| Log in with an unknown username | *Identical* message — no account enumeration |
| Get the password wrong 5 times | Account locked for 15 minutes |
| Forgot password → code → new password | Signed out everywhere; new password works |
| Reload the page while signed in | Still signed in (the refresh cookie) |
| Click Logout | Back to `/login`; the back button does not get you in |

---

## How the session works

- **Access token** — a short-lived JWT (`JWT_ACCESS_TTL`, 15 minutes by
  default). Held in memory plus `sessionStorage`, so reloading a tab keeps the
  session but closing it ends the session.
- **Refresh token** — an opaque random string, primarily an **httpOnly cookie**
  that JavaScript cannot read. `withCredentials: true` is what makes the browser
  send it.
- The cookie is `SameSite=None; Secure`, because the SPA and the API are on
  different origins. Browsers treat `http://localhost` as a secure context, so
  this works without TLS in development. Set `ADMIN_COOKIE_CROSS_SITE=false` for
  a same-site deployment to get `SameSite=Lax` instead.
- Because some browsers drop a cross-site cookie regardless, the backend also
  returns the refresh token in the login body and the app keeps that as a
  fallback: a refresh is retried with the stored copy if the cookie-only attempt
  fails.
- On a 401 the axios interceptor refreshes **once** and replays the original
  request. Concurrent 401s share one in-flight refresh, so ten widgets loading
  at once do not fire ten refreshes and rotate the token out from under each
  other.
- Only one refresh token is valid per admin at a time. Refreshing replaces it,
  so a stolen token stops working as soon as the real operator refreshes.

Admin tokens cannot be confused with customer tokens, for three independent
reasons: a different signing secret, an `aud: "admin"` claim checked on every
request, and a lookup against the `admins` collection rather than `customers`.
This is verified by a test that forges a token with the customer secret and
another with the admin secret but no audience claim — both are rejected.

---

## Password policy

Enforced in `backend/src/utils/adminPasswordPolicy.js` and mirrored for the
checklist in `src/lib/passwordPolicy.js`. **Change both, or the UI will tick a
box the API rejects.**

**Required** (sign-up is refused without these):

- at least 8 characters
- at least one special character, e.g. `! @ # $ % & *`

**Recommended** (these only move the strength meter):

- an uppercase letter, a lowercase letter, a number, 10+ characters

The sign-up form has one password field, visible by default, and no "confirm
password" — there is nothing to mistype unseen. The eye button hides it for
anyone working on a shared screen.

> The brief specified both "8+ with a special character" (§2.1) and "10+ with
> upper, lower, number and special" (§2.3). The §2.1 rule is enforced, since it
> is the one that also says to drop the confirm-password field; the §2.3 rules
> are shown as recommendations and feed the strength meter. Say the word if you
> want the stricter set to block instead.

---

## Project layout

```
admin-travels/
  src/
    main.jsx                  entry point
    App.jsx                   the router and its three guard groups
    index.css                 Tailwind layers + base styles
    lib/
      api.js                  axios instance, session storage, refresh logic
      constants.js            enums mirrored from the backend
      format.js               dates, money, countdowns
      passwordPolicy.js       mirror of the backend policy
      vehicleConstants.js     vehicle enums and their labels
      driverConstants.js      driver statuses and their labels
    auth/
      AuthContext.jsx         session state and operations
      RouteGuards.jsx         Protected / PublicOnly / SuperAdmin
    components/
      OtpInput.jsx            the six-box code entry
      PasswordChecklist.jsx   rule checklist + strength meter
      vehicles/
        ImageUploader.jsx     picker with the client-side limits
        GalleryManager.jsx    cover, reorder and delete saved photos
      layout/
        AuthLayout.jsx        frame for the auth pages
        AppShell.jsx          sidebar, top bar, drawer
      ui/
        Button.jsx  Card.jsx  Field.jsx  Feedback.jsx  Spinner.jsx
        Pagination.jsx        the pager both list pages use
    pages/
      DashboardPage.jsx
      ComingSoonPage.jsx
      vehicles/
        VehicleListPage.jsx   list, filters, search, pagination
        VehicleFormPage.jsx   create and edit, plus photo management
      drivers/
        DriverListPage.jsx    the roster, counts, filters, search
        DriverFormPage.jsx    create and edit a driver
      auth/
        LoginPage.jsx  SignupPage.jsx  VerifyOtpPage.jsx
        ForgotPasswordPage.jsx  ResetPasswordPage.jsx
```

---

## Building for deployment

```bash
npm run build       # -> dist/
npm run preview     # serve dist/ locally to check it
```

`dist/` is static files; host them anywhere. Two things must be true in
production:

1. **The SPA needs history fallback.** Every unknown path must serve
   `index.html`, or a refresh on `/bookings` returns a 404 from the web server.

   nginx:

   ```nginx
   location / {
     try_files $uri $uri/ /index.html;
   }
   ```

   Netlify (`public/_redirects`): `/* /index.html 200`
   Vercel: `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`

2. **Serve it over HTTPS.** The refresh cookie is `Secure`; over plain HTTP in
   production the browser will drop it and every reload will sign the operator
   out.

Set `VITE_API_BASE_URL` to the deployed API before building — it is baked in at
build time, not read at runtime. Add the deployed origin to the backend's
`CORS_ORIGINS` and `ADMIN_WEB_ORIGIN`.

---

## Security notes

- CORS is restricted to `CORS_ORIGINS`; the admin origin must be listed.
- `helmet`, rate limiting and input sanitisation are applied on the backend.
  Admin sign-in has its own limiter keyed on the submitted identifier *and* the
  IP, so spraying one username from many addresses is throttled while a shared
  office IP does not lock out a colleague who mistyped.
- Five failed attempts lock an account for 15 minutes
  (`ADMIN_MAX_FAILED_LOGINS`, `ADMIN_LOCK_MINUTES`).
- Login answers with one generic "Invalid credentials." for both a wrong
  password and an unknown account. Status messages (pending / blocked /
  unverified) are only reachable *after* the password verifies, so they leak
  nothing.
- `forgot-password` and `resend-otp` answer identically whether or not the
  account exists.
- OTPs are stored only as SHA-256 digests, expire via a TTL index, are consumed
  on first use, and are blocked after `OTP_MAX_ATTEMPTS` wrong guesses.
- Stack traces are never returned in production.
- `.env` is gitignored. Do not commit it.

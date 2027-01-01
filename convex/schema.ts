import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { EXAM_KEYS } from "./lib/exam";
import {
  formPetValidator,
  ownerValidator,
  wantValidator,
  payValidator,
} from "./lib/bookingForm";
import { quickValidator } from "./lib/quickBook";

export const speciesValidator = v.union(
  v.literal("dog"),
  v.literal("cat"),
  v.literal("other"),
);

export const bookingStatusValidator = v.union(
  v.literal("booked"), // confirmed by the team, pet not here yet
  v.literal("checked_in"), // pet is on site
  v.literal("checked_out"), // stay finished
  v.literal("cancelled"),
);

export const careKindValidator = v.union(
  v.literal("meal"),
  v.literal("walk"),
  v.literal("medication"),
  v.literal("note"),
  v.literal("incident"),
);

export const enquiryStageValidator = v.union(
  v.literal("new"), // just asked, nobody has come yet
  v.literal("visited"), // came to see the place
  v.literal("follow_up"), // needs a call back
  // No longer offered. Old leads saved as booked show under Visited.
  v.literal("booked"),
  v.literal("lost"),
);

export const enquirySourceValidator = v.union(
  // What the team picks from now on.
  v.literal("google_search"),
  v.literal("meta_ads"),
  v.literal("instagram_bio"),
  v.literal("google_business"),
  // Older choices, kept so leads saved with them still load.
  v.literal("call"),
  v.literal("walk_in"),
  v.literal("whatsapp"),
  v.literal("instagram"),
  v.literal("google"),
  v.literal("referral"),
  v.literal("website"), // the public enquiry form
  v.literal("booking_form"), // the public booking link, /book
  v.literal("other"),
);

// One line of a bill: a price-list item, the stay, an offer (negative) or
// a typed-in extra. Saved with the payment so it shows what was paid for.
export const billLineValidator = v.object({
  itemId: v.string(),
  name: v.string(),
  qty: v.number(),
  size: v.optional(
    v.union(v.literal("small"), v.literal("medium"), v.literal("large")),
  ),
  amountPaise: v.number(),
});

export const paymentMethodValidator = v.union(
  v.literal("upi"),
  v.literal("cash"),
  v.literal("card"),
  v.literal("bank"),
  // Paid out of the customer's credit (from a credit note). No money moves.
  v.literal("credit"),
);

// How a refund goes back. Credit means it stays with us as the customer's credit.
export const refundMethodValidator = v.union(
  v.literal("upi"),
  v.literal("cash"),
  v.literal("card"),
  v.literal("bank"),
);

export const offerKindValidator = v.union(
  v.literal("percent"), // e.g. 10% off
  v.literal("flat"), // e.g. ₹200 off
  v.literal("buy_get"), // buy 2, get 1 free, on one price-list item
);

export const leaveKindValidator = v.union(
  v.literal("casual"),
  v.literal("sick"),
  v.literal("other"),
);

export const slotValidator = v.union(v.literal("am"), v.literal("pm"));

const mark = v.optional(
  v.union(v.literal("N"), v.literal("A"), v.literal("NE")),
);

/**
 * What can be written on an admission / clinical examination sheet. Every
 * field is optional, so a save only carries what changed. Kept in step with
 * the paper sheet the lounge used before.
 */
export const sheetFieldsValidator = {
  kind: v.optional(v.union(v.literal("admission"), v.literal("exam"))),
  time: v.optional(v.string()), // HH:MM
  age: v.optional(v.string()),
  sex: v.optional(v.union(v.literal("male"), v.literal("female"))),
  neutered: v.optional(v.boolean()),
  colour: v.optional(v.string()),
  address: v.optional(v.string()),
  // History and intake: the pet parent fills these.
  reason: v.optional(v.string()),
  diet: v.optional(v.string()),
  concerns: v.optional(v.string()),
  products: v.optional(
    v.array(v.object({ date: v.string(), product: v.string() })),
  ),
  instructions: v.optional(v.string()),
  // Clinical examination and vitals: the team fills these.
  exam: v.optional(
    v.object(
      Object.fromEntries(EXAM_KEYS.map((k) => [k, mark])) as Record<
        (typeof EXAM_KEYS)[number],
        typeof mark
      >,
    ),
  ),
  temperature: v.optional(v.string()),
  tempUnit: v.optional(v.union(v.literal("C"), v.literal("F"))),
  heartRate: v.optional(v.string()),
  respiration: v.optional(v.string()),
  crt: v.optional(v.string()),
  mmColour: v.optional(v.string()),
  bcs: v.optional(v.string()),
  overallStatus: v.optional(v.string()),
  action: v.optional(v.string()),
};

/** One photo or video on an update. */
export const mediaValidator = v.object({
  storageId: v.id("_storage"),
  kind: v.union(v.literal("photo"), v.literal("video")),
  width: v.number(),
  height: v.number(),
  bytes: v.number(),
  durationS: v.optional(v.number()),
  // A still frame shown before a video plays.
  posterId: v.optional(v.id("_storage")),
});

export default defineSchema({
  // Pet parents. Saved by the team for now; customer logins come later.
  customers: defineTable({
    name: v.string(),
    phone: v.string(), // digits only, e.g. "9876543210"
    // Customer ID, shown as RPLC001. Given once, never reused.
    num: v.optional(v.number()),
    altPhone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
    // Labels like "regular" or "staff family". Offers can be tied to one.
    tags: v.optional(v.array(v.string())),
    // When they first became a customer, if before they were typed in here.
    addedAt: v.optional(v.number()),
    createdBy: v.string(), // staff id
    // Parent app sign-in (Pet ID + 4-digit passcode). The first time, they
    // prove it's them with the phone number on file and pick a passcode.
    passHash: v.optional(v.string()), // PBKDF2, hex
    passSalt: v.optional(v.string()), // hex
    passFails: v.optional(v.number()), // wrong tries in a row
    passLockedUntil: v.optional(v.number()),
    // The team turned their app access off. Signing in is refused until a
    // new link is sent from their profile.
    appOff: v.optional(v.boolean()),
  })
    .index("by_num", ["num"])
    .index("by_phone", ["phone"])
    .searchIndex("search_name", { searchField: "name" }),

  pets: defineTable({
    customerId: v.id("customers"),
    name: v.string(),
    species: speciesValidator,
    breed: v.optional(v.string()),
    sex: v.optional(v.union(v.literal("male"), v.literal("female"))),
    birthDate: v.optional(v.string()), // YYYY-MM-DD
    weightKg: v.optional(v.number()),
    // Size on the boarding price list, remembered from the last booking.
    boardSize: v.optional(
      v.union(
        v.literal("small"),
        v.literal("medium"),
        v.literal("large"),
        v.literal("giant"),
      ),
    ),
    neutered: v.optional(v.boolean()),
    vaccinated: v.boolean(),
    vaccinationNotes: v.optional(v.string()),
    // What, how much and when. Shown on the feeding checklist.
    feeding: v.optional(v.string()),
    // Veg or non-veg, shown next to the pet on the day's sheet.
    diet: v.optional(v.union(v.literal("veg"), v.literal("nonveg"))),
    // Medicines to give during a stay. Filling this adds a meds task to Today.
    medication: v.optional(v.string()),
    medicalNotes: v.optional(v.string()),
    allergies: v.optional(v.string()),
    // Last deworming and tick and flea treatment, YYYY-MM-DD.
    dewormedOn: v.optional(v.string()),
    tickTreatedOn: v.optional(v.string()),
    behaviourNotes: v.optional(v.string()),
    vetName: v.optional(v.string()),
    vetPhone: v.optional(v.string()),
    archived: v.boolean(),
    // Pet ID: 1 shows as RPL001. Given in the order pets were added.
    num: v.optional(v.number()),
  })
    .index("by_customer", ["customerId", "archived"])
    .index("by_num", ["num"])
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["archived"],
    }),

  services: defineTable({
    name: v.string(),
    description: v.optional(v.string()),
    // Per pet, per night (boarding) or per day (day care), in paise.
    // Unset until an admin enters the price.
    pricePaise: v.optional(v.number()),
    unit: v.union(v.literal("night"), v.literal("day")),
    active: v.boolean(),
    sortOrder: v.number(),
    // Add-on services (grooming, swims and the rest) are priced from these
    // groups of the price list. Boarding and day care have none.
    groups: v.optional(v.array(v.string())),
  }).index("by_active", ["active", "sortOrder"]),

  bookings: defineTable({
    customerId: v.id("customers"),
    serviceId: v.id("services"),
    petIds: v.array(v.id("pets")),
    checkIn: v.string(), // YYYY-MM-DD
    checkOut: v.string(), // YYYY-MM-DD; same day for day care
    units: v.number(), // nights or days, per pet
    // Rate per pet per unit, copied at booking time so later price edits
    // don't change old bookings. Unset if the service had no price yet.
    unitPricePaise: v.optional(v.number()),
    totalPaise: v.optional(v.number()),
    status: bookingStatusValidator,
    notes: v.optional(v.string()),
    // Grooming, swims and other add-ons from the price list, each for one
    // pet (or the whole booking), priced when booked. Offers are a line with
    // a negative amount. Already counted in totalPaise.
    extras: v.optional(
      v.array(
        v.object({
          itemId: v.string(),
          name: v.string(),
          petId: v.optional(v.id("pets")),
          qty: v.number(),
          date: v.string(),
          amountPaise: v.number(),
        }),
      ),
    ),
    // Which kennel or room each pet sleeps in. A pet left out is unassigned.
    rooms: v.optional(
      v.array(v.object({ petId: v.id("pets"), roomId: v.id("rooms") })),
    ),
    createdBy: v.string(),
    checkedInAt: v.optional(v.number()),
    // What the pet came with (bed, toys, food, leash), with a photo each,
    // so it all goes home again.
    belongings: v.optional(
      v.array(
        v.object({
          id: v.string(),
          petId: v.optional(v.id("pets")),
          name: v.string(),
          photoId: v.optional(v.id("_storage")),
          addedBy: v.string(),
          // Ticked at check-out once it has gone home.
          back: v.optional(v.boolean()),
        }),
      ),
    ),
    checkedInBy: v.optional(v.string()),
    // A photo of each pet as it arrives and as it leaves, taken at the desk.
    // The desk asked the doctor for the medical report at check-out.
    doctorAsk: v.optional(
      v.object({
        at: v.number(),
        byName: v.string(),
        by: v.optional(v.string()),
      }),
    ),
    pics: v.optional(
      v.array(
        v.object({
          petId: v.id("pets"),
          at: v.union(v.literal("in"), v.literal("out")),
          photoId: v.id("_storage"),
          by: v.string(),
        }),
      ),
    ),
    // Ticked at check-out: everything the pet came with went home again.
    belongingsBack: v.optional(v.object({ at: v.number(), by: v.string() })),
    // The 45-minute "settled in" photo: sent, or skipped with Not now.
    settleDone: v.optional(v.boolean()),
    checkedOutAt: v.optional(v.number()),
    checkedOutBy: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
    cancelledBy: v.optional(v.string()),
    // Made in Add booking and not paid yet. Kept off the Lounge and every
    // list until the money comes in, and removed if it never does.
    // One visit of a subscription: a repeat booking paid by Razorpay autopay.
    subscriptionId: v.optional(v.id("subscriptions")),
    unpaid: v.optional(v.boolean()),
    // The second stay of a two-stay booking is paid with the first.
    payWith: v.optional(v.id("bookings")),
    // The owner and pets first saved with this unpaid booking, so they go
    // too if it's never paid.
    madeWith: v.optional(
      v.object({
        customerId: v.optional(v.id("customers")),
        petIds: v.array(v.id("pets")),
      }),
    ),
  })
    .index("by_checkIn", ["checkIn"])
    .index("by_status_checkIn", ["status", "checkIn"])
    .index("by_customer", ["customerId"]),

  // Sent from the public booking link. Nothing goes on the Lounge until an
  // owner accepts it; then the owner, pets and bookings are made from it.
  bookingRequests: defineTable({
    kind: v.union(v.literal("visit"), v.literal("profile")),
    status: v.union(
      v.literal("new"),
      v.literal("accepted"),
      v.literal("declined"),
    ),
    phone: v.string(), // the owner's, digits only
    owner: ownerValidator,
    pets: v.array(formPetValidator),
    want: wantValidator,
    idProof: v.optional(v.id("_storage")),
    // By place in pets.
    photos: v.array(
      v.object({
        pet: v.number(),
        kind: v.union(v.literal("photo"), v.literal("vaccine")),
        storageId: v.id("_storage"),
      }),
    ),
    // Which version of the terms they ticked.
    agreed: v.string(),
    decidedAt: v.optional(v.number()),
    decidedBy: v.optional(v.string()),
    customerId: v.optional(v.id("customers")),
    bookingIds: v.optional(v.array(v.id("bookings"))),
    pay: v.optional(payValidator),
    // Pay now: the Razorpay order made for the estimate, and the payment
    // once it arrived.
    payOrderId: v.optional(v.string()),
    payAmountPaise: v.optional(v.number()),
    paidPaymentId: v.optional(v.id("payments")),
    paidPaise: v.optional(v.number()),
    // The lead this form made, or added to.
    enquiryId: v.optional(v.id("enquiries")),
  })
    .index("by_status", ["status"])
    .index("by_payOrder", ["payOrderId"])
    .index("by_phone", ["phone"]),

  // Sent from the short booking form at /book. Each one is a lead too (see
  // enquiryId); the team calls to confirm it.
  quickBookings: defineTable({
    ...quickValidator.fields, // phone is digits only here
    amountPaise: v.number(), // the price shown on the form
    enquiryId: v.optional(v.id("enquiries")),
    // Pay now: the Razorpay order, and the payment once it arrived.
    payOrderId: v.optional(v.string()),
    paidPaymentId: v.optional(v.id("payments")),
    paidPaise: v.optional(v.number()),
  })
    .index("by_phone", ["phone"])
    .index("by_payOrder", ["payOrderId"]),

  // Money received, for a booking (paid in parts if need be) or as an advance
  // from an enquiry. Admins only.
  payments: defineTable({
    // Paid for a booking, or an advance from an enquiry. Exactly one is set.
    bookingId: v.optional(v.id("bookings")),
    enquiryId: v.optional(v.id("enquiries")),
    // The enquiry an advance came in on, once it has moved to the booking.
    fromEnquiryId: v.optional(v.id("enquiries")),
    customerId: v.optional(v.id("customers")),
    amountPaise: v.number(),
    method: paymentMethodValidator,
    paidOn: v.string(), // YYYY-MM-DD
    note: v.optional(v.string()),
    items: v.optional(v.array(billLineValidator)),
    // Razorpay payment id when it came in through a QR code or link.
    razorpayPaymentId: v.optional(v.string()),
    // Set when this money was taken against a stand-alone invoice.
    invoiceId: v.optional(v.id("invoices")),
    // Payment ID shown to staff and parents, e.g. PAY48271936.
    ref: v.optional(v.string()),
    // The bank's or UPI app's transaction ID, from the parent's receipt.
    transId: v.optional(v.string()),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_paidOn", ["paidOn"])
    .index("by_ref", ["ref"])
    .index("by_booking", ["bookingId"])
    .index("by_enquiry", ["enquiryId"])
    .index("by_invoice", ["invoiceId"])
    .index("by_customer", ["customerId"]),

  // A Razorpay QR code or payment link we're waiting on. Turns into a row in
  // payments once Razorpay says the money arrived.
  payRequests: defineTable({
    bookingId: v.optional(v.id("bookings")),
    enquiryId: v.optional(v.id("enquiries")),
    kind: v.union(v.literal("qr"), v.literal("link")),
    amountPaise: v.number(),
    items: v.array(billLineValidator),
    status: v.union(
      v.literal("creating"),
      v.literal("waiting"),
      v.literal("paid"),
      v.literal("closed"),
      v.literal("failed"),
    ),
    razorpayId: v.optional(v.string()), // qr_... or plink_...
    // Test keys can't make UPI QR codes, so a test QR is a payment link
    // drawn as a QR. Scanning it opens Razorpay's test checkout.
    qrFromLink: v.optional(v.boolean()),
    url: v.optional(v.string()), // QR image, or the link to pay
    error: v.optional(v.string()),
    // Where Razorpay sent the link.
    sentTo: v.optional(
      v.object({ phone: v.string(), email: v.optional(v.string()) }),
    ),
    expiresAt: v.number(), // ms
    paymentId: v.optional(v.id("payments")),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_razorpayId", ["razorpayId"])
    .index("by_booking", ["bookingId"]),

  // Kennels and rooms. Each row on the Bookings board is one of these.
  rooms: defineTable({
    name: v.string(), // "Kennel 1", "Cat room"
    group: v.string(), // "Dog kennels", "Cat room": rows are grouped by this
    species: speciesValidator, // who can stay in it
    capacity: v.number(), // pets at once
    sortOrder: v.number(),
    active: v.boolean(),
  }).index("by_active", ["active", "sortOrder"]),

  // Everything the team does for a pet during a stay.
  // Ticks on the daily schedule (Lounge > Manage): one row per pet, task, day.
  // What a pet parent writes back to the team from their app. The team's side
  // of the chat is petUpdates, so photos and notes already sent show there too.
  // Someone writing in a family's chat right now, so the other side sees
  // "typing". One row per side; "until" runs out a few seconds after the
  // last key press.
  typing: defineTable({
    customerId: v.id("customers"),
    who: v.union(v.literal("team"), v.literal("parent")),
    name: v.string(),
    until: v.number(),
  }).index("by_customer_who", ["customerId", "who"]),

  chatMessages: defineTable({
    customerId: v.id("customers"),
    // The stay they were on when they wrote, if any.
    bookingId: v.optional(v.id("bookings")),
    text: v.string(),
    // When someone on the team opened the chat after it came in.
    readAt: v.optional(v.number()),
  }).index("by_customer", ["customerId"]),

  // One row per slot per day once the deadline check has run, so the owners
  // hear about a missed slot once.
  checkAlerts: defineTable({ date: v.string(), task: v.string() }).index(
    "by_date_task",
    ["date", "task"],
  ),

  dailyChecks: defineTable({
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(), // YYYY-MM-DD, IST
    task: v.string(), // a key from convex/lib/schedule.ts
    staffId: v.string(),
    staffName: v.string(),
  })
    .index("by_date", ["date"])
    .index("by_pet_date", ["petId", "date", "task"]),

  careLogs: defineTable({
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    date: v.string(), // YYYY-MM-DD, the day it happened
    kind: careKindValidator,
    slot: v.optional(slotValidator), // morning or evening round
    note: v.optional(v.string()),
    staffId: v.string(),
    staffName: v.string(),
  })
    .index("by_date", ["date"])
    .index("by_booking", ["bookingId"]),

  // People who asked about a stay but haven't booked yet. Admins only.
  enquiries: defineTable({
    name: v.string(),
    phone: v.string(), // digits only
    petName: v.optional(v.string()),
    species: v.optional(speciesValidator),
    breed: v.optional(v.string()),
    serviceId: v.optional(v.id("services")),
    from: v.optional(v.string()), // YYYY-MM-DD, dates they asked about
    to: v.optional(v.string()),
    // When they're coming to see the place, in IST. Both set or neither.
    visitDate: v.optional(v.string()), // YYYY-MM-DD
    visitTime: v.optional(v.string()), // HH:MM, 24-hour
    // Visits asked for on the public form wait for an admin's tick.
    visitStatus: v.optional(
      v.union(v.literal("pending"), v.literal("confirmed")),
    ),
    // When the team offered them a different visit time and is waiting on
    // their reply. Cleared once the visit is ticked or crossed.
    visitMovedAt: v.optional(v.number()),
    source: enquirySourceValidator,
    note: v.optional(v.string()),
    stage: enquiryStageValidator,
    lostReason: v.optional(v.string()),
    stageAt: v.number(), // when it last moved stage
    // When they first asked, if it was before the lead was typed in here.
    askedAt: v.optional(v.number()),
    // From the website's free-visit form.
    email: v.optional(v.string()),
    websiteLeadId: v.optional(v.string()),
    createdBy: v.string(),
  })
    .index("by_stage", ["stage"])
    .index("by_visitDate", ["visitDate"])
    .index("by_visitStatus", ["visitStatus", "visitDate"])
    .index("by_phone", ["phone"])
    .index("by_websiteLead", ["websiteLeadId"])
    // Add booking finds people who asked or visited but aren't customers yet.
    .searchIndex("search_name", { searchField: "name" })
    .searchIndex("search_petName", { searchField: "petName" }),

  // Shots a pet has had, and when the next one is due. Feeds Reminders.
  vaccinations: defineTable({
    petId: v.id("pets"),
    vaccine: v.string(), // "DHPPi", "Rabies", "Kennel Cough", "Tricat"...
    givenOn: v.optional(v.string()), // YYYY-MM-DD
    dueOn: v.optional(v.string()), // YYYY-MM-DD, next shot
    note: v.optional(v.string()),
    createdBy: v.string(),
  })
    .index("by_pet", ["petId"])
    .index("by_dueOn", ["dueOn"]),

  // A vaccination booked with the vet, for a pet on file or for a lead who
  // isn't a customer yet. Marking a pet's one given saves the shot on its record.
  vaccineVisits: defineTable({
    petId: v.optional(v.id("pets")),
    enquiryId: v.optional(v.id("enquiries")),
    vaccine: v.string(),
    date: v.string(), // YYYY-MM-DD
    time: v.string(), // HH:MM, 24-hour, IST
    status: v.union(
      v.literal("booked"),
      v.literal("given"),
      v.literal("cancelled"),
    ),
    note: v.optional(v.string()),
    shotId: v.optional(v.id("vaccinations")), // the record made when given
    createdBy: v.string(),
  })
    .index("by_date", ["date", "time"])
    .index("by_enquiry", ["enquiryId"]),

  // Reminders the team adds by hand. They sit on the Reminders board with the
  // ones worked out from vaccines, grooming and birthdays.
  customReminders: defineTable({
    what: v.string(),
    date: v.string(), // YYYY-MM-DD, the day it is due
    petId: v.optional(v.id("pets")),
    // Which pill it sits under on the board. Unset is "Others".
    type: v.optional(
      v.union(
        v.literal("vaccine"),
        v.literal("birthday"),
        v.literal("deworming"),
        v.literal("grooming"),
      ),
    ),
    note: v.optional(v.string()),
    addedBy: v.string(),
    addedByName: v.string(),
  }).index("by_date", ["date"]),

  // A reminder someone dealt with. Reminders themselves are worked out from
  // care items and birthdays; this only remembers which are done.
  // key: "care:<petId>:<item>:<last date>", "bday:<petId>:<year>". Older keys
  // (vax:, due:, lead:, groom:) are from before and match nothing now.
  reminderDone: defineTable({
    key: v.string(),
    doneBy: v.string(),
    doneByName: v.string(),
    // Where it sits on the Reminders board. Unset (older rows) means done;
    // "doing" is the old name for "sent".
    stage: v.optional(
      v.union(
        v.literal("doing"),
        v.literal("sent"),
        v.literal("coming"),
        v.literal("done"),
        v.literal("no"),
        // Taken off the board by hand. The reminder is worked out from the
        // pet's records, so this row is what keeps it away.
        v.literal("deleted"),
      ),
    ),
    at: v.optional(v.number()),
    // The number the reminder went to on WhatsApp, for matching the reply.
    phone: v.optional(v.string()),
  })
    .index("by_key", ["key"])
    .index("by_phone", ["phone", "stage"]),

  // The day's to-do board: pet care jobs and facility jobs.
  tasks: defineTable({
    date: v.string(), // YYYY-MM-DD
    title: v.string(),
    kind: v.union(v.literal("pet"), v.literal("facility")),
    petId: v.optional(v.id("pets")),
    bookingId: v.optional(v.id("bookings")),
    time: v.optional(v.string()), // HH:MM, 24-hour
    assignee: v.optional(v.string()), // staff id; unset means anyone
    status: v.union(v.literal("todo"), v.literal("doing"), v.literal("done")),
    note: v.optional(v.string()),
    doneBy: v.optional(v.string()),
    doneByName: v.optional(v.string()),
    createdBy: v.string(),
  }).index("by_date", ["date"]),

  // Messages sent to pet parents during a stay (walk, meal, playtime...).
  petUpdates: defineTable({
    bookingId: v.id("bookings"),
    petIds: v.array(v.id("pets")),
    date: v.string(), // YYYY-MM-DD, IST
    tags: v.array(v.string()),
    message: v.string(),
    // Photos and videos, already shrunk on the phone before upload.
    media: v.optional(v.array(mediaValidator)),
    sentBy: v.string(),
    sentByName: v.string(),
  })
    .index("by_date", ["date"])
    .index("by_booking", ["bookingId"]),

  // A pet parent's private link into the parent app. Only a hash of the
  // secret is kept; the secret itself only ever lives in the parent's link.
  // A team member's own sign-in PIN, once they've swapped out the temporary one.
  staffPins: defineTable({
    staffId: v.string(),
    hash: v.string(),
    salt: v.string(),
  }).index("by_staff", ["staffId"]),

  // Wrong PINs in a row, per person. Kept here, not in the server's memory, so
  // the lock holds across restarts and every copy of the server.
  staffPinTries: defineTable({
    staffId: v.string(),
    fails: v.number(), // since the last lock or right PIN
    locks: v.number(), // each one in a row lasts longer
    lockedUntil: v.optional(v.number()),
  }).index("by_staff", ["staffId"]),

  parentLinks: defineTable({
    customerId: v.id("customers"),
    tokenHash: v.string(),
    createdBy: v.string(),
    revoked: v.boolean(),
    lastSeenAt: v.optional(v.number()),
    // Last opened as the installed app (from the Home Screen), not a browser tab.
    appAt: v.optional(v.number()),
    // When a ping to that phone bounced because the app was deleted.
    appGoneAt: v.optional(v.number()),
  })
    .index("by_hash", ["tokenHash"])
    .index("by_customer", ["customerId"]),

  // Vaccine reminders already pushed, so the daily check never repeats one.
  // "week": due within 7 days, "today": due today, "overdue": past due
  // (sent again at most once a week).
  vaccineNudges: defineTable({
    vaccinationId: v.id("vaccinations"),
    kind: v.union(v.literal("week"), v.literal("today"), v.literal("overdue")),
    sentOn: v.string(), // YYYY-MM-DD, IST
  }).index("by_vaccination", ["vaccinationId", "kind"]),

  // Web push subscriptions. A parent's phone or a team member's phone.
  // A message the desk sent to parents' phones. Admins only.
  broadcasts: defineTable({
    title: v.string(),
    body: v.string(),
    audience: v.union(v.literal("all"), v.literal("staying"), v.literal("one")),
    customerId: v.optional(v.id("customers")), // older single picks
    customerIds: v.optional(v.array(v.id("customers"))), // parents picked by hand
    parents: v.number(), // parents it was meant for
    phones: v.optional(v.number()), // phones it reached, once sent
    sentBy: v.string(),
    sentByName: v.string(),
  }),

  pushSubs: defineTable({
    customerId: v.optional(v.id("customers")),
    staffId: v.optional(v.string()),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
  })
    .index("by_endpoint", ["endpoint"])
    .index("by_customer", ["customerId"])
    .index("by_staff", ["staffId"]),

  // Money going out. Admins only.
  expenses: defineTable({
    date: v.string(), // YYYY-MM-DD
    title: v.string(),
    category: v.union(
      v.literal("food"),
      v.literal("supplies"),
      v.literal("salary"),
      v.literal("rent"),
      v.literal("utilities"),
      v.literal("vet"),
      v.literal("repairs"),
      v.literal("marketing"),
      v.literal("other"),
    ),
    amountPaise: v.number(),
    method: refundMethodValidator, // money that actually left: never "credit"
    note: v.optional(v.string()),
    createdBy: v.string(),
    createdByName: v.string(),
  }).index("by_date", ["date"]),

  // Staff clocking in and out. One row per person per day.
  attendance: defineTable({
    staffId: v.string(),
    staffName: v.string(),
    date: v.string(), // YYYY-MM-DD, IST
    clockIn: v.number(), // ms
    clockOut: v.optional(v.number()),
  })
    .index("by_date", ["date"])
    .index("by_staff_date", ["staffId", "date"]),

  settings: defineTable({
    businessName: v.string(),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    // Most pets on site on any one night. Unset means no limit warning.
    capacity: v.optional(v.number()),
    checkInTime: v.string(), // "11:00"
    checkOutTime: v.string(), // "10:00"
  }),

  // The admission / clinical examination sheet, one per pet per stay. The
  // pet parent fills the intake part through a private link once something
  // is paid; the team fills the rest. Both see each other's changes live.
  // Numbered invoices. For a booking (its payments count towards it) or on
  // their own (payments with invoiceId count). Paid / part paid / unpaid is
  // worked out from the payments, never stored.
  invoices: defineTable({
    number: v.number(), // 1, 2, 3... shown as #0001
    customerId: v.id("customers"),
    bookingId: v.optional(v.id("bookings")),
    petIds: v.array(v.id("pets")),
    lines: v.array(billLineValidator),
    totalPaise: v.number(),
    status: v.union(v.literal("draft"), v.literal("issued"), v.literal("void")),
    issuedOn: v.optional(v.string()), // YYYY-MM-DD
    note: v.optional(v.string()),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_number", ["number"])
    .index("by_customer", ["customerId"])
    .index("by_booking", ["bookingId"]),

  // Money going back. A refund pays it out; a credit note keeps it as the
  // customer's credit, spent later as a payment with method "credit".
  refunds: defineTable({
    kind: v.union(v.literal("refund"), v.literal("credit")),
    number: v.number(), // per kind: refund #1, credit note #1
    customerId: v.id("customers"),
    bookingId: v.optional(v.id("bookings")),
    invoiceId: v.optional(v.id("invoices")),
    paymentId: v.optional(v.id("payments")),
    amountPaise: v.number(),
    method: v.optional(refundMethodValidator), // refunds only
    reason: v.string(),
    date: v.string(), // YYYY-MM-DD
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_date", ["date"])
    .index("by_customer", ["customerId"])
    .index("by_kind_number", ["kind", "number"]),

  // Prepaid packs on sale, e.g. "10 Day Pack": daycare, 10 days, 45 days to use.
  packs: defineTable({
    name: v.string(),
    species: v.optional(v.union(v.literal("dog"), v.literal("cat"))), // unset: any
    service: v.string(), // what a session is, e.g. "Daycare"
    sessions: v.number(),
    pricePaise: v.number(),
    validDays: v.number(),
    active: v.boolean(),
  }),

  // A pack sold to one pet. Sessions are counted down in packUses.
  packSales: defineTable({
    packId: v.id("packs"),
    name: v.string(), // copied at sale, so later edits don't change it
    service: v.string(),
    customerId: v.id("customers"),
    petId: v.id("pets"),
    sessions: v.number(),
    pricePaise: v.number(),
    startsOn: v.string(), // YYYY-MM-DD
    expiresOn: v.string(), // YYYY-MM-DD, last day it can be used
    paymentId: v.optional(v.id("payments")),
    cancelled: v.optional(v.boolean()),
    // Set when this month came from a monthly plan.
    planId: v.optional(v.id("monthlyPlans")),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_customer", ["customerId"])
    .index("by_pet", ["petId"])
    .index("by_expiresOn", ["expiresOn"])
    .index("by_plan", ["planId"]),

  // A pack that renews itself every month for one pet (a monthly day care
  // plan). Each month is a fresh packSale, to be paid.
  monthlyPlans: defineTable({
    packId: v.id("packs"),
    customerId: v.id("customers"),
    petId: v.id("pets"),
    startsOn: v.string(), // YYYY-MM-DD, the first month's first day
    nextOn: v.string(), // YYYY-MM-DD, when the next month starts
    stopped: v.optional(v.boolean()),
    stoppedByName: v.optional(v.string()),
    // Stopped by cancelling this month, so bringing it back starts it again.
    stoppedFor: v.optional(v.id("packSales")),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_next", ["stopped", "nextOn"])
    .index("by_pet", ["petId"]),

  packUses: defineTable({
    saleId: v.id("packSales"),
    date: v.string(), // YYYY-MM-DD
    bookingId: v.optional(v.id("bookings")),
    by: v.string(),
    byName: v.string(),
  }).index("by_sale", ["saleId", "date"]),

  // Discounts the desk can give on a bill. See convex/lib/offers.ts for the maths.
  offers: defineTable({
    name: v.string(),
    kind: offerKindValidator,
    percent: v.optional(v.number()), // percent: 1 to 100
    flatPaise: v.optional(v.number()), // flat
    itemId: v.optional(v.string()), // buy_get (required), percent/flat: only this price-list item
    buy: v.optional(v.number()), // buy_get: buy this many...
    get: v.optional(v.number()), // ...get this many free
    tag: v.optional(v.string()), // only for customers with this tag
    validFrom: v.optional(v.string()), // YYYY-MM-DD
    validTo: v.optional(v.string()),
    active: v.boolean(),
    createdBy: v.string(),
  }),

  // Monthly pay per person. Kept apart from shifts so only admins ever read it.
  salaries: defineTable({
    staffId: v.string(),
    monthlyPaise: v.number(),
  }).index("by_staff", ["staffId"]),

  // One row per person per month once an admin marks the salary paid.
  salaryPayments: defineTable({
    staffId: v.string(),
    month: v.string(), // YYYY-MM
    amountPaise: v.number(),
    paidBy: v.string(),
    paidByName: v.string(),
    // The line it added to Expense, taken back with it on undo.
    expenseId: v.optional(v.id("expenses")),
  })
    .index("by_month", ["month"])
    .index("by_staff_month", ["staffId", "month"]),

  // People added from the People page. Full timers are paid by the month;
  // freelancers (groomers, trainers) by the day or the job. They sign in
  // with the PIN picked when they were added (kept hashed in staffPins).
  teamMembers: defineTable({
    name: v.string(),
    role: v.string(),
    kind: v.union(v.literal("full_time"), v.literal("freelancer")),
    payPaise: v.number(), // a month for full time, one unit for freelancers
    payUnit: v.union(v.literal("month"), v.literal("day"), v.literal("job")),
    phone: v.optional(v.string()),
    photoId: v.optional(v.id("_storage")),
    // admin: sees everything, money included. Unset or staff: daily work.
    access: v.optional(v.union(v.literal("admin"), v.literal("staff"))),
    active: v.boolean(),
    createdBy: v.string(),
  }),

  // Birthday and joining day per person, for the People page.
  staffInfo: defineTable({
    staffId: v.string(),
    birthday: v.optional(v.string()), // MM-DD, no year
    joined: v.optional(v.string()), // YYYY-MM-DD
  }).index("by_staff", ["staffId"]),

  // Each person's usual hours and week off. One row per staff id.
  shifts: defineTable({
    staffId: v.string(),
    start: v.string(), // HH:MM
    end: v.string(), // HH:MM
    weekOff: v.array(v.number()), // 0 = Sunday ... 6 = Saturday
  }).index("by_staff", ["staffId"]),

  leaves: defineTable({
    staffId: v.string(),
    staffName: v.string(),
    from: v.string(), // YYYY-MM-DD
    to: v.string(), // YYYY-MM-DD, same as from for one day
    days: v.number(),
    kind: leaveKindValidator,
    reason: v.optional(v.string()),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("declined"),
    ),
    decidedBy: v.optional(v.string()),
    decidedByName: v.optional(v.string()),
    decidedAt: v.optional(v.number()),
  })
    .index("by_status", ["status", "from"])
    .index("by_staff", ["staffId", "from"])
    .index("by_from", ["from"]),

  // A short-lived ticket behind the QR code at the desk: scanning it lets a
  // phone take one photo of one pet for one stay, with no sign-in.
  snaps: defineTable({
    token: v.string(),
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    // A desk photo says check-in or check-out; a schedule photo names its
    // slot and day, and ticks that slot once the photo is in.
    at: v.optional(v.union(v.literal("in"), v.literal("out"))),
    task: v.optional(v.string()),
    date: v.optional(v.string()),
    by: v.string(),
    byId: v.optional(v.string()),
    expiresAt: v.number(),
    usedAt: v.optional(v.number()),
  }).index("by_token", ["token"]),

  // A booking that repeats, paid by Razorpay autopay. The first visit is an
  // ordinary booking; later ones are booked a week ahead once the parent has
  // approved the autopay.
  subscriptions: defineTable({
    customerId: v.id("customers"),
    bookingId: v.id("bookings"), // the first visit, and the pattern for the rest
    startsOn: v.string(),
    repeat: v.object({
      every: v.number(),
      unit: v.union(v.literal("day"), v.literal("week"), v.literal("month")),
      weekdays: v.optional(v.array(v.number())),
    }),
    ends: v.union(
      v.object({ kind: v.literal("never") }),
      v.object({ kind: v.literal("count"), count: v.number() }),
      v.object({ kind: v.literal("on"), date: v.string() }),
    ),
    perVisitPaise: v.number(),
    chargePaise: v.number(), // what one autopay charge takes
    // setting_up: asking Razorpay. waiting: the parent hasn't approved yet.
    status: v.union(
      v.literal("setting_up"),
      v.literal("waiting"),
      v.literal("active"),
      v.literal("halted"),
      v.literal("cancelled"),
      v.literal("ended"),
      v.literal("failed"),
    ),
    razorpayPlanId: v.optional(v.string()),
    razorpayId: v.optional(v.string()),
    shortUrl: v.optional(v.string()),
    nextChargeAt: v.optional(v.number()),
    paidCount: v.optional(v.number()),
    // Visit dates already booked or looked at, so none is made twice.
    booked: v.array(v.string()),
    // Something a person has to sort out, in plain words.
    problem: v.optional(v.string()),
    checks: v.optional(v.number()),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_customer", ["customerId"])
    .index("by_booking", ["bookingId"])
    .index("by_razorpay", ["razorpayId"])
    .index("by_status", ["status"]),

  // The doctor's report for one pet on one stay. Only a doctor writes and
  // signs it; once signed it is locked.
  medicalReports: defineTable({
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    weightKg: v.optional(v.number()),
    temperature: v.optional(v.string()),
    condition: v.optional(
      v.union(v.literal("good"), v.literal("fair"), v.literal("poor")),
    ),
    findings: v.optional(v.string()),
    treatment: v.optional(v.string()),
    advice: v.optional(v.string()),
    // The doctor's own words, and the short note written from them for the
    // parent. Both can be edited before signing.
    plain: v.optional(v.string()),
    parentNote: v.optional(v.string()),
    writtenBy: v.string(),
    writtenByName: v.string(),
    signedBy: v.optional(v.string()),
    signedByName: v.optional(v.string()),
    signedAt: v.optional(v.number()),
  }).index("by_booking", ["bookingId"]),

  sheets: defineTable({
    bookingId: v.id("bookings"),
    petId: v.id("pets"),
    recordNo: v.number(),
    token: v.string(), // the pet parent's private link
    ...sheetFieldsValidator,
    parentSentAt: v.optional(v.number()), // when the pet parent tapped Send
    signedBy: v.optional(v.string()),
    signedByName: v.optional(v.string()),
    signedAt: v.optional(v.number()),
    // Who changed it last, so the other side sees "Neha is filling this in".
    editedBy: v.optional(v.string()), // "parent" or a staff name
    editedAt: v.optional(v.number()),
  })
    .index("by_booking", ["bookingId"])
    .index("by_token", ["token"])
    .index("by_recordNo", ["recordNo"]),
});

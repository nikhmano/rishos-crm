import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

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
  v.literal("booked"),
  v.literal("lost"),
);

export const enquirySourceValidator = v.union(
  v.literal("call"),
  v.literal("walk_in"),
  v.literal("whatsapp"),
  v.literal("instagram"),
  v.literal("google"),
  v.literal("referral"),
  v.literal("website"), // the public enquiry form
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
);

export const slotValidator = v.union(v.literal("am"), v.literal("pm"));

export default defineSchema({
  // Pet parents. Saved by the team for now; customer logins come later.
  customers: defineTable({
    name: v.string(),
    phone: v.string(), // digits only, e.g. "9876543210"
    altPhone: v.optional(v.string()),
    email: v.optional(v.string()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdBy: v.string(), // staff id
  })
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
    neutered: v.optional(v.boolean()),
    vaccinated: v.boolean(),
    vaccinationNotes: v.optional(v.string()),
    // What, how much and when. Shown on the feeding checklist.
    feeding: v.optional(v.string()),
    // Medicines to give during a stay. Filling this adds a meds task to Today.
    medication: v.optional(v.string()),
    medicalNotes: v.optional(v.string()),
    behaviourNotes: v.optional(v.string()),
    vetName: v.optional(v.string()),
    vetPhone: v.optional(v.string()),
    archived: v.boolean(),
  })
    .index("by_customer", ["customerId", "archived"])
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
    // Which kennel or room each pet sleeps in. A pet left out is unassigned.
    rooms: v.optional(
      v.array(v.object({ petId: v.id("pets"), roomId: v.id("rooms") })),
    ),
    createdBy: v.string(),
    checkedInAt: v.optional(v.number()),
    checkedInBy: v.optional(v.string()),
    checkedOutAt: v.optional(v.number()),
    checkedOutBy: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
    cancelledBy: v.optional(v.string()),
  })
    .index("by_checkIn", ["checkIn"])
    .index("by_status_checkIn", ["status", "checkIn"])
    .index("by_customer", ["customerId"]),

  // Money received, for a booking (paid in parts if need be) or as an advance
  // from an enquiry. Admins only.
  payments: defineTable({
    // Paid for a booking, or an advance from an enquiry. Exactly one is set.
    bookingId: v.optional(v.id("bookings")),
    enquiryId: v.optional(v.id("enquiries")),
    customerId: v.optional(v.id("customers")),
    amountPaise: v.number(),
    method: paymentMethodValidator,
    paidOn: v.string(), // YYYY-MM-DD
    note: v.optional(v.string()),
    items: v.optional(v.array(billLineValidator)),
    // Razorpay payment id when it came in through a QR code or link.
    razorpayPaymentId: v.optional(v.string()),
    createdBy: v.string(),
    createdByName: v.string(),
  })
    .index("by_paidOn", ["paidOn"])
    .index("by_booking", ["bookingId"])
    .index("by_enquiry", ["enquiryId"]),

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
  }).index("by_razorpayId", ["razorpayId"]),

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
    source: enquirySourceValidator,
    note: v.optional(v.string()),
    stage: enquiryStageValidator,
    lostReason: v.optional(v.string()),
    stageAt: v.number(), // when it last moved stage
    createdBy: v.string(),
  })
    .index("by_stage", ["stage"])
    .index("by_visitDate", ["visitDate"])
    .index("by_visitStatus", ["visitStatus", "visitDate"])
    .index("by_phone", ["phone"]),

  settings: defineTable({
    businessName: v.string(),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    // Most pets on site on any one night. Unset means no limit warning.
    capacity: v.optional(v.number()),
    checkInTime: v.string(), // "11:00"
    checkOutTime: v.string(), // "10:00"
  }),
});

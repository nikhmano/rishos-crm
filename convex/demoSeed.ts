import { ConvexError } from "convex/values";
import { internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { addDays, todayIst } from "./lib/dates";

/**
 * Made-up customers, pets, stays, money and leads for the demo copy of the
 * CRM. It only runs where DEMO is set, and only on an empty database, so it
 * can never touch the real lounge.
 */
const PEOPLE: [string, string, string, "dog" | "cat", string, number][] = [
  ["Ananya Rao", "9845012301", "Bruno", "dog", "Labrador Retriever", 28],
  ["Karthik Shetty", "9845012302", "Simba", "dog", "Golden Retriever", 31],
  ["Meera Iyer", "9845012303", "Coco", "dog", "Shih Tzu", 6],
  ["Rohan Gowda", "9845012304", "Rocky", "dog", "German Shepherd", 34],
  ["Divya Nair", "9845012305", "Misty", "cat", "Persian", 4],
  ["Arjun Reddy", "9845012306", "Tyson", "dog", "Rottweiler", 42],
  ["Sneha Kulkarni", "9845012307", "Oreo", "dog", "Beagle", 11],
  ["Vikram Hegde", "9845012308", "Leo", "dog", "Indie", 18],
  ["Priya Menon", "9845012309", "Luna", "cat", "Indian Shorthair", 3.5],
  ["Aditya Bhat", "9845012310", "Max", "dog", "Pug", 8],
  ["Lakshmi Prasad", "9845012311", "Bella", "dog", "Cocker Spaniel", 12],
  ["Nikhil Jain", "9845012312", "Zoro", "dog", "Siberian Husky", 24],
  ["Shruti Desai", "9845012313", "Milo", "dog", "Pomeranian", 4],
  ["Rahul Verma", "9845012314", "Sheru", "dog", "Indie", 20],
  ["Kavya Murthy", "9845012315", "Ginger", "cat", "Bengal", 4.2],
  ["Suresh Babu", "9845012316", "Buddy", "dog", "Dachshund", 9],
  ["Tanvi Shah", "9845012317", "Pepper", "dog", "Boxer", 27],
  ["Manoj Kumar", "9845012318", "Chiku", "dog", "Lhasa Apso", 7],
];
const AREAS = [
  "Kengeri",
  "RR Nagar",
  "Banashankari",
  "Vijayanagar",
  "Jayanagar",
  "Nagarbhavi",
];
// Stays: who, first day (days from today), nights, where it stands, part paid.
const STAYS: [number, number, number, "in" | "booked" | "out", number][] = [
  [0, -3, 5, "in", 1],
  [1, -1, 4, "in", 0.5],
  [2, -2, 2, "in", 1],
  [3, -4, 4, "in", 0],
  [4, -1, 3, "in", 1],
  [5, -2, 6, "in", 0.5],
  [6, -3, 3, "in", 1],
  [7, -1, 2, "in", 0],
  [8, -2, 5, "in", 1],
  [9, 0, 3, "booked", 0],
  [10, 0, 2, "booked", 1],
  [11, 1, 4, "booked", 0],
  [12, 3, 2, "booked", 0],
  [13, -12, 3, "out", 1],
  [14, -15, 4, "out", 1],
  [15, -9, 2, "out", 1],
  [16, -20, 5, "out", 1],
  [17, -7, 3, "out", 0.6],
  [0, -30, 4, "out", 1],
  [1, -41, 2, "out", 1],
  [3, -25, 6, "out", 1],
  [6, -18, 1, "out", 1],
];

export const fill = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (process.env.DEMO !== "1")
      throw new ConvexError("This only runs on the demo copy.");
    if (await ctx.db.query("customers").first()) return "already filled";
    const t = todayIst();
    const by = "demo";
    const night = 85000;
    let boarding = (await ctx.db.query("services").take(20)).find(
      (s) => s.unit === "night",
    )?._id;
    boarding ??= await ctx.db.insert("services", {
      name: "Boarding",
      description: "Overnight stay, charged per night",
      unit: "night",
      active: true,
      sortOrder: 1,
    });
    await ctx.db.patch("services", boarding, { pricePaise: night });
    const rooms = await ctx.db.query("rooms").take(100);
    const dogRooms = rooms.filter((r) => r.species === "dog");
    const catRooms = rooms.filter((r) => r.species === "cat");

    const who: {
      c: Id<"customers">;
      p: Id<"pets">;
      species: "dog" | "cat";
    }[] = [];
    for (const [
      i,
      [name, phone, pet, species, breed, kg],
    ] of PEOPLE.entries()) {
      const c = await ctx.db.insert("customers", {
        name,
        phone,
        num: i + 1,
        address: `${12 + i * 7}, ${3 + (i % 6)}th Cross, ${AREAS[i % AREAS.length]}, Bengaluru`,
        addedAt: Date.now() - (45 - i) * 864e5,
        createdBy: by,
      });
      // Birthdays land around today so the reminders have something to show.
      const born = `${2019 + (i % 5)}${addDays(t, i * 3 - 12).slice(4)}`;
      const p = await ctx.db.insert("pets", {
        customerId: c,
        name: pet,
        species,
        breed,
        sex: i % 2 ? "female" : "male",
        birthDate: born,
        weightKg: kg,
        neutered: i % 3 === 0,
        vaccinated: true,
        diet: i % 4 === 0 ? "veg" : "nonveg",
        feeding:
          i % 2
            ? "Two meals, 8 am and 7 pm. Curd rice at night."
            : "Kibble twice a day, chicken and rice in the evening.",
        allergies: i % 7 === 3 ? "Chicken skin" : undefined,
        behaviourNotes:
          i % 5 === 1 ? "Shy with big dogs for the first hour." : undefined,
        dewormedOn: addDays(t, -(70 + i * 4)),
        archived: false,
        num: i + 1,
      });
      who.push({ c, p, species });
      const shots =
        species === "cat"
          ? ["Rabies", "Tricat"]
          : ["Rabies", "DHPPi", "Kennel Cough"];
      for (const [k, vaccine] of shots.entries()) {
        const due = addDays(t, (i - 6) * 5 + k * 9);
        await ctx.db.insert("vaccinations", {
          petId: p,
          vaccine,
          givenOn: addDays(due, -365),
          dueOn: due,
          createdBy: by,
        });
      }
    }

    let dog = 0;
    let cat = 0;
    let ref = 48120377;
    const methods = ["upi", "cash", "card", "upi"] as const;
    for (const [n, [w, start, nights, state, part]] of STAYS.entries()) {
      const { c, p, species } = who[w];
      const checkIn = addDays(t, start);
      const checkOut = addDays(checkIn, nights);
      const total = nights * night + (n % 4 === 0 ? 60000 : 0);
      const room =
        state === "out"
          ? undefined
          : species === "cat"
            ? catRooms[cat++ % Math.max(1, catRooms.length)]
            : dogRooms[dog++ % Math.max(1, dogRooms.length)];
      const inAt = Date.parse(`${checkIn}T10:15:00+05:30`) + n * 7 * 60000;
      const b = await ctx.db.insert("bookings", {
        customerId: c,
        serviceId: boarding,
        petIds: [p],
        checkIn,
        checkOut,
        units: nights,
        unitPricePaise: night,
        totalPaise: total,
        status:
          state === "in"
            ? "checked_in"
            : state === "out"
              ? "checked_out"
              : "booked",
        extras:
          n % 4 === 0
            ? [
                {
                  itemId: "demo_groom",
                  name: "Bath and brush",
                  petId: p,
                  qty: 1,
                  date: checkIn,
                  amountPaise: 60000,
                },
              ]
            : undefined,
        rooms: room ? [{ petId: p, roomId: room._id }] : undefined,
        belongings:
          state === "booked"
            ? undefined
            : ["Leash", "Food bowl", n % 2 ? "Blanket" : "Favourite toy"].map(
                (name, k) => ({
                  id: `d${n}${k}`,
                  petId: p,
                  name,
                  addedBy: "Kuldeep",
                  back: state === "out" ? true : undefined,
                }),
              ),
        createdBy: by,
        checkedInAt: state === "booked" ? undefined : inAt,
        checkedInBy: state === "booked" ? undefined : "kuldeep",
        checkedOutAt:
          state === "out"
            ? Date.parse(`${checkOut}T17:40:00+05:30`)
            : undefined,
        checkedOutBy: state === "out" ? "kuldeep" : undefined,
      });
      const paid = Math.round((total * part) / 100) * 100;
      if (paid > 0)
        await ctx.db.insert("payments", {
          bookingId: b,
          customerId: c,
          amountPaise: paid,
          method: methods[n % methods.length],
          paidOn: state === "out" ? checkOut : checkIn > t ? t : checkIn,
          ref: `PAY${ref++ * 7 + n}`.slice(0, 11),
          createdBy: by,
          createdByName: "Kuldeep",
        });
    }

    const LEADS: [
      string,
      string,
      string,
      "meta_ads" | "google_search" | "instagram_bio" | "google_business",
      "new" | "visited" | "follow_up" | "lost",
    ][] = [
      ["Pooja Bhatt", "9900112201", "Scooby", "meta_ads", "new"],
      ["Harish Rao", "9900112202", "Bolt", "google_search", "new"],
      ["Neha Kapoor", "9900112203", "Cookie", "instagram_bio", "visited"],
      ["Sandeep Pai", "9900112204", "Jimmy", "google_business", "follow_up"],
      ["Ritu Agarwal", "9900112205", "Snowy", "meta_ads", "new"],
      ["Varun Shenoy", "9900112206", "Duke", "meta_ads", "visited"],
      ["Asha Kamath", "9900112207", "Kitty", "google_search", "lost"],
      ["Deepak Naik", "9900112208", "Bruno", "meta_ads", "follow_up"],
    ];
    for (const [i, [name, phone, petName, source, stage]] of LEADS.entries())
      await ctx.db.insert("enquiries", {
        name,
        phone,
        petName,
        species: petName === "Kitty" ? "cat" : "dog",
        from: addDays(t, 4 + i),
        to: addDays(t, 7 + i),
        visitDate: stage === "new" ? addDays(t, 1 + (i % 3)) : undefined,
        visitTime: stage === "new" ? "11:30" : undefined,
        source,
        stage,
        lostReason:
          stage === "lost" ? "Found a place closer to home" : undefined,
        note: i % 2 ? "Wants to see the play area first." : undefined,
        stageAt: Date.now() - i * 5 * 36e5,
        askedAt: Date.now() - i * 9 * 36e5,
        createdBy: by,
      });

    const ASKS: [string, string, string, string, "dog" | "cat", number][] = [
      ["Farah Khan", "9900223301", "Tiger", "Indie", "dog", 2],
      ["Gautam Rao", "9900223302", "Whiskey", "Labrador Retriever", "dog", 5],
      ["Isha Pillai", "9900223303", "Nala", "Persian", "cat", 3],
    ];
    for (const [
      i,
      [name, phone, pet, breed, species, nights],
    ] of ASKS.entries())
      await ctx.db.insert("bookingRequests", {
        kind: "visit",
        status: "new",
        phone,
        owner: {
          name,
          phone,
          emergencyName: "Family",
          emergencyPhone: `99002244${10 + i}`,
          address: `${40 + i}, 2nd Main, ${AREAS[i]}`,
          city: "Bengaluru",
          state: "Karnataka",
          pincode: "560060",
        },
        pets: [
          {
            name: pet,
            species,
            breed,
            birthDate: addDays(t, -900 - i * 200),
            sex: i % 2 ? "female" : "male",
            weightBand: species === "cat" ? "Under 5 kg" : "10 to 25 kg",
            photoConsent: true,
            rabiesOn: addDays(t, -120),
            coreOn: addDays(t, -120),
            meds: [],
            diet: "nonveg",
            meals: [{ food: "Kibble", time: "08:00", qty: "1 cup" }],
          },
        ],
        want: {
          boarding: {
            pets: [0],
            from: addDays(t, 2 + i),
            to: addDays(t, 2 + i + nights),
            inTime: "10:00",
            outTime: "17:00",
            pickup: false,
          },
        },
        photos: [],
        agreed: "demo",
        pay: i === 1 ? "now" : "dropoff",
      });

    const SPEND: [
      string,
      (
        | "food"
        | "supplies"
        | "utilities"
        | "vet"
        | "repairs"
        | "marketing"
        | "rent"
      ),
      number,
    ][] = [
      ["Kibble, 3 bags", "food", 870000],
      ["Chicken and rice, week", "food", 320000],
      ["Floor cleaner and mops", "supplies", 145000],
      ["Electricity bill", "utilities", 612000],
      ["Water tanker", "utilities", 90000],
      ["Tick and flea spray", "vet", 210000],
      ["Kennel latch repair", "repairs", 65000],
      ["Meta ads", "marketing", 840000],
      ["Rent", "rent", 4500000],
      ["Towels and shampoo", "supplies", 188000],
    ];
    for (const [i, [title, category, amountPaise]] of SPEND.entries())
      await ctx.db.insert("expenses", {
        date: addDays(t, -i * 2),
        title,
        category,
        amountPaise,
        method: i % 3 ? "upi" : "cash",
        createdBy: by,
        createdByName: "Kuldeep",
      });
    return "filled";
  },
});

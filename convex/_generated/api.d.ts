/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as assistant from "../assistant.js";
import type * as assistantData from "../assistantData.js";
import type * as attendance from "../attendance.js";
import type * as belongings from "../belongings.js";
import type * as bookingPay from "../bookingPay.js";
import type * as bookingRequests from "../bookingRequests.js";
import type * as bookings from "../bookings.js";
import type * as broadcasts from "../broadcasts.js";
import type * as care from "../care.js";
import type * as chat from "../chat.js";
import type * as checkAlerts from "../checkAlerts.js";
import type * as checks from "../checks.js";
import type * as crons from "../crons.js";
import type * as customers from "../customers.js";
import type * as demoSeed from "../demoSeed.js";
import type * as desk from "../desk.js";
import type * as earnings from "../earnings.js";
import type * as enquiries from "../enquiries.js";
import type * as expenses from "../expenses.js";
import type * as fullReport from "../fullReport.js";
import type * as http from "../http.js";
import type * as invoiceSend from "../invoiceSend.js";
import type * as invoices from "../invoices.js";
import type * as leadAlerts from "../leadAlerts.js";
import type * as leave from "../leave.js";
import type * as lib_advances from "../lib/advances.js";
import type * as lib_appStatus from "../lib/appStatus.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_bookingEstimate from "../lib/bookingEstimate.js";
import type * as lib_bookingForm from "../lib/bookingForm.js";
import type * as lib_clean from "../lib/clean.js";
import type * as lib_customerNum from "../lib/customerNum.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_discount from "../lib/discount.js";
import type * as lib_exam from "../lib/exam.js";
import type * as lib_leadLink from "../lib/leadLink.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_offers from "../lib/offers.js";
import type * as lib_parentAuth from "../lib/parentAuth.js";
import type * as lib_paymentRef from "../lib/paymentRef.js";
import type * as lib_petId from "../lib/petId.js";
import type * as lib_prices from "../lib/prices.js";
import type * as lib_quickBook from "../lib/quickBook.js";
import type * as lib_repeat from "../lib/repeat.js";
import type * as lib_schedule from "../lib/schedule.js";
import type * as lib_shotDue from "../lib/shotDue.js";
import type * as lib_staffToken from "../lib/staffToken.js";
import type * as lib_stayMoney from "../lib/stayMoney.js";
import type * as lib_tags from "../lib/tags.js";
import type * as lib_vaccines from "../lib/vaccines.js";
import type * as lib_whatsapp from "../lib/whatsapp.js";
import type * as media from "../media.js";
import type * as meds from "../meds.js";
import type * as newBooking from "../newBooking.js";
import type * as offers from "../offers.js";
import type * as packs from "../packs.js";
import type * as parent from "../parent.js";
import type * as parentLinks from "../parentLinks.js";
import type * as parentLogin from "../parentLogin.js";
import type * as parents from "../parents.js";
import type * as payments from "../payments.js";
import type * as people from "../people.js";
import type * as peopleAsk from "../peopleAsk.js";
import type * as petHistory from "../petHistory.js";
import type * as pets from "../pets.js";
import type * as push from "../push.js";
import type * as pushData from "../pushData.js";
import type * as quickBook from "../quickBook.js";
import type * as razorpay from "../razorpay.js";
import type * as refunds from "../refunds.js";
import type * as reminders from "../reminders.js";
import type * as removals from "../removals.js";
import type * as reportAi from "../reportAi.js";
import type * as reports from "../reports.js";
import type * as rooms from "../rooms.js";
import type * as salaryPay from "../salaryPay.js";
import type * as services from "../services.js";
import type * as settings from "../settings.js";
import type * as sheets from "../sheets.js";
import type * as staffInfo from "../staffInfo.js";
import type * as staffPins from "../staffPins.js";
import type * as stayAlerts from "../stayAlerts.js";
import type * as subscriptions from "../subscriptions.js";
import type * as tasks from "../tasks.js";
import type * as team from "../team.js";
import type * as today from "../today.js";
import type * as typing from "../typing.js";
import type * as updates from "../updates.js";
import type * as vaccinations from "../vaccinations.js";
import type * as vaccineNudges from "../vaccineNudges.js";
import type * as vaccineVisits from "../vaccineVisits.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  assistant: typeof assistant;
  assistantData: typeof assistantData;
  attendance: typeof attendance;
  belongings: typeof belongings;
  bookingPay: typeof bookingPay;
  bookingRequests: typeof bookingRequests;
  bookings: typeof bookings;
  broadcasts: typeof broadcasts;
  care: typeof care;
  chat: typeof chat;
  checkAlerts: typeof checkAlerts;
  checks: typeof checks;
  crons: typeof crons;
  customers: typeof customers;
  demoSeed: typeof demoSeed;
  desk: typeof desk;
  earnings: typeof earnings;
  enquiries: typeof enquiries;
  expenses: typeof expenses;
  fullReport: typeof fullReport;
  http: typeof http;
  invoiceSend: typeof invoiceSend;
  invoices: typeof invoices;
  leadAlerts: typeof leadAlerts;
  leave: typeof leave;
  "lib/advances": typeof lib_advances;
  "lib/appStatus": typeof lib_appStatus;
  "lib/auth": typeof lib_auth;
  "lib/bookingEstimate": typeof lib_bookingEstimate;
  "lib/bookingForm": typeof lib_bookingForm;
  "lib/clean": typeof lib_clean;
  "lib/customerNum": typeof lib_customerNum;
  "lib/dates": typeof lib_dates;
  "lib/discount": typeof lib_discount;
  "lib/exam": typeof lib_exam;
  "lib/leadLink": typeof lib_leadLink;
  "lib/money": typeof lib_money;
  "lib/offers": typeof lib_offers;
  "lib/parentAuth": typeof lib_parentAuth;
  "lib/paymentRef": typeof lib_paymentRef;
  "lib/petId": typeof lib_petId;
  "lib/prices": typeof lib_prices;
  "lib/quickBook": typeof lib_quickBook;
  "lib/repeat": typeof lib_repeat;
  "lib/schedule": typeof lib_schedule;
  "lib/shotDue": typeof lib_shotDue;
  "lib/staffToken": typeof lib_staffToken;
  "lib/stayMoney": typeof lib_stayMoney;
  "lib/tags": typeof lib_tags;
  "lib/vaccines": typeof lib_vaccines;
  "lib/whatsapp": typeof lib_whatsapp;
  media: typeof media;
  meds: typeof meds;
  newBooking: typeof newBooking;
  offers: typeof offers;
  packs: typeof packs;
  parent: typeof parent;
  parentLinks: typeof parentLinks;
  parentLogin: typeof parentLogin;
  parents: typeof parents;
  payments: typeof payments;
  people: typeof people;
  peopleAsk: typeof peopleAsk;
  petHistory: typeof petHistory;
  pets: typeof pets;
  push: typeof push;
  pushData: typeof pushData;
  quickBook: typeof quickBook;
  razorpay: typeof razorpay;
  refunds: typeof refunds;
  reminders: typeof reminders;
  removals: typeof removals;
  reportAi: typeof reportAi;
  reports: typeof reports;
  rooms: typeof rooms;
  salaryPay: typeof salaryPay;
  services: typeof services;
  settings: typeof settings;
  sheets: typeof sheets;
  staffInfo: typeof staffInfo;
  staffPins: typeof staffPins;
  stayAlerts: typeof stayAlerts;
  subscriptions: typeof subscriptions;
  tasks: typeof tasks;
  team: typeof team;
  today: typeof today;
  typing: typeof typing;
  updates: typeof updates;
  vaccinations: typeof vaccinations;
  vaccineNudges: typeof vaccineNudges;
  vaccineVisits: typeof vaccineVisits;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
};

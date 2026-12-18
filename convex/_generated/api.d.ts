/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as bookings from "../bookings.js";
import type * as care from "../care.js";
import type * as customers from "../customers.js";
import type * as earnings from "../earnings.js";
import type * as enquiries from "../enquiries.js";
import type * as http from "../http.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_clean from "../lib/clean.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_money from "../lib/money.js";
import type * as lib_prices from "../lib/prices.js";
import type * as lib_staffToken from "../lib/staffToken.js";
import type * as newBooking from "../newBooking.js";
import type * as payments from "../payments.js";
import type * as pets from "../pets.js";
import type * as razorpay from "../razorpay.js";
import type * as rooms from "../rooms.js";
import type * as services from "../services.js";
import type * as settings from "../settings.js";
import type * as today from "../today.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  bookings: typeof bookings;
  care: typeof care;
  customers: typeof customers;
  earnings: typeof earnings;
  enquiries: typeof enquiries;
  http: typeof http;
  "lib/auth": typeof lib_auth;
  "lib/clean": typeof lib_clean;
  "lib/dates": typeof lib_dates;
  "lib/money": typeof lib_money;
  "lib/prices": typeof lib_prices;
  "lib/staffToken": typeof lib_staffToken;
  newBooking: typeof newBooking;
  payments: typeof payments;
  pets: typeof pets;
  razorpay: typeof razorpay;
  rooms: typeof rooms;
  services: typeof services;
  settings: typeof settings;
  today: typeof today;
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

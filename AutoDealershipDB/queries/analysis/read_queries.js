/* =============================================================================
 *  autoDealershipDB — Read Queries (Q1–Q8, Q14, Q17, Q18)
 * -----------------------------------------------------------------------------
 *  Read-only. Run in mongosh after:  load("queries/lib.js")
 *  Each statement returns a cursor; run them one at a time to see the output.
 *
 *  ID   Collection      Purpose                                Rows  Index
 *  ---  --------------  -------------------------------------  ----  -------------------------
 *  Q1   vehicles        Inventory by make, model, year, price     8  idx_inventory_esr_cover
 *  Q2   sales           Customer purchase history                 1  idx_sales_customer_date
 *  Q3   sales           Sale details with snapshots               1  _id_
 *  Q4   serviceRecords  Full service history of a vehicle         2  idx_service_vehicle_date
 *  Q5   salespeople     Dealership staff list                     5  (collection scan, 5 docs)
 *  Q6   vehicles        Vehicles with all selected features      20  (78 match, limit 20)
 *  Q7   vehicles        EVs with range >= 300 km                 20  (28 match, limit 20)
 *  Q8   vehicles        Vehicle details + recent services         1  _id_
 *  Q14  sales           Salesperson's sales, October 2026         1  idx_sales_date
 *  Q17  customers       Find customer by name OR phone            1  idx_customers_name + _phone
 *  Q18  sales           Dealership sales, October 2026            3  idx_sales_dealership_date
 * ========================================================================== */


/*
 *  Q1 — Available vehicles by dealership, make, model, year and price
 *  Index: idx_inventory_esr_cover (covered query: no documents fetched)
 *
 *  Note: every available F-150 priced $30k–$60k is a Used 2021 model. The only
 *  newer available F-150 (a New 2026 at $66,995) is above the price cap, so a
 *  year >= 2022 filter would return 0 rows.
 */

db.vehicles.find(
  {
    dealership_REF: dealershipId,
    status: "Available",
    make: "Ford",
    model: "F-150",
    year: { $gte: 2021 },
    askingPrice: { $gte: NumberDecimal("30000.00"), $lte: NumberDecimal("60000.00") }
  },
  { _id: 0, VIN: 1, make: 1, model: 1, year: 1, askingPrice: 1, mileageKm: 1 }
).sort({ askingPrice: 1, _id: 1 }).limit(20);


/*
 *  Q2 — Customer purchase history, newest first
 *  Index: idx_sales_customer_date (141 keys examined -> 1)
 */

db.sales.find(
  { customer_REF: customerId },
  { _id: 1, saleDate: 1, salePrice: 1, vehicleSnapshot: 1 }
).sort({ saleDate: -1, _id: -1 });


/*
 *  Q3 — One sale with its customer and vehicle snapshots
 *  Index: _id_
 */

db.sales.find(
  { _id: saleId },
  { _id: 0, saleDate: 1, salePrice: 1, payment: 1, customerSnapshot: 1, vehicleSnapshot: 1, dealership_REF: 1 }
);


/*
 *  Q4 — Complete service history of one vehicle, newest first
 *  Index: idx_service_vehicle_date
 */

db.serviceRecords.find(
  { vehicle_REF: serviceVehicleId },
  { _id: 0, serviceDate: 1, serviceType: 1, description: 1, cost: 1, mileageAtServiceKm: 1 }
).sort({ serviceDate: -1, _id: -1 });


/* 
 *  Q5 — Salespeople at a dealership
 *  No index: a collection scan is appropriate for 5 documents
 */

db.salespeople.find(
  { dealership_REF: dealershipId },
  { _id: 0, firstName: 1, lastName: 1, position: 1, email: 1, phone: 1 }
).sort({ lastName: 1, firstName: 1, _id: 1 });


/*
 *  Q6 — Available vehicles that have ALL the selected features ($all)
 */

db.vehicles.find(
  {
    dealership_REF: dealershipId,
    status: "Available",
    features: { $all: ["heated seats", "backup camera"] }
  },
  { _id: 0, VIN: 1, make: 1, model: 1, askingPrice: 1, features: 1 }
).sort({ askingPrice: 1, _id: 1 }).limit(20);


/*
 *  Q7 — Available electric vehicles with a range of at least 300 km
 */

db.vehicles.find(
  {
    dealership_REF: dealershipId,
    status: "Available",
    powertrainType: "electric",
    "specifications.batteryRangeKm": { $gte: 300 }
  },
  {
    _id: 0, VIN: 1, make: 1, model: 1, askingPrice: 1,
    "specifications.batteryRangeKm": 1, "specifications.batteryCapacityKWh": 1
  }
).sort({ "specifications.batteryRangeKm": -1, _id: 1 }).limit(20);


/*
 *  Q8 — Vehicle details with its 3 most recent services (embedded summary)
 *  Index: _id_
 */

db.vehicles.find(
  { _id: serviceVehicleId },
  {
    _id: 0, VIN: 1, make: 1, model: 1, year: 1, askingPrice: 1, mileageKm: 1, status: 1,
    specifications: 1, features: 1, recentServices: { $slice: 3 }
  }
);


/*
 *  Q14 — One salesperson's sales in a date range
 *  Dates are UTC with an exclusive upper bound.
 */

db.sales.find(
  {
    salesperson_REF: salespersonId,
    saleDate: { $gte: ISODate("2026-10-01T00:00:00Z"), $lt: ISODate("2026-11-01T00:00:00Z") }
  },
  { _id: 1, saleDate: 1, salePrice: 1, customerSnapshot: 1, vehicleSnapshot: 1 }
).sort({ saleDate: -1, _id: -1 });


/*
 *  Q17 — Find a customer by name OR phone
 *  Index: idx_customers_name + idx_customers_phone (OR plan, one per branch)
 *
 *  In an app, include only the branches for the criteria supplied. Phone is
 *  unique (at most one match); names are not, so the user picks the row.
*/

db.customers.find(
  { $or: [{ firstName: "Sarah", lastName: "Walker" }, { phone: "+12505550123" }] },
  { _id: 1, firstName: 1, lastName: 1, phone: 1, email: 1, address: 1 }
).sort({ lastName: 1, firstName: 1, _id: 1 }).limit(10);


/* 
 *  Q18 — All of a dealership's sales in a date range
 *  Index: idx_sales_dealership_date (Equality dealership, then Range date)
 *
 *  Uses sales.dealership_REF (the dealership at the time of sale), not the
 *  salesperson's current dealership. No limit: a month has only a few sales.
 */

db.sales.find(
  {
    dealership_REF: dealershipId,
    saleDate: { $gte: ISODate("2026-10-01T00:00:00Z"), $lt: ISODate("2026-11-01T00:00:00Z") }
  },
  { _id: 1, saleDate: 1, salePrice: 1, customerSnapshot: 1, vehicleSnapshot: 1, salesperson_REF: 1 }
).sort({ saleDate: -1 });

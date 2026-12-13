/* =============================================================================
 *  autoDealershipDB — Aggregation Pipelines (P1–P5)
 * -----------------------------------------------------------------------------
 *  Read-only. Run in mongosh:  load("queries/aggregations/pipelines_P1-P5.js")
 *  Each pipeline prints its result rows.
 *
 *  ID  Collection      Business question                        Key stages
 *  --  --------------  ---------------------------------------  -----------------------
 *  P1  sales           Monthly revenue, Jul–Oct 2026            $group by month
 *  P2  sales           Salesperson revenue ranking, Jul–Oct     $group, $lookup
 *  P3  sales           Top 10 best-selling makes and models     $group on snapshot
 *  P4  vehicles        Available inventory by price band        $bucket
 *  P5  serviceRecords  Top 10 vehicles by total service cost    $group, $addToSet, $lookup
 *
 *  P1 and P2 use the window Jul 1 – Nov 1 2026 (20 sales; UTC, upper bound
 *  exclusive). The $match on saleDate can use idx_sales_date.
 * ========================================================================== */

(() => {
  const d   = db.getSiblingDB("autoDealershipDB");
  const H   = d.dealerships.findOne({ name: "Harewood Auto Group" })._id;
  const win = { saleDate: { $gte: ISODate("2026-07-01T00:00:00Z"), $lt: ISODate("2026-11-01T00:00:00Z") } };


  /* 
   *  P1 — Monthly sales revenue
   *  Number of sales, revenue, average, smallest and largest sale per month.
   */

  print("== P1 Monthly sales revenue ==");
  d.sales.aggregate([
    // 1. Only sales in the reporting window
    { $match: win },

    // 2. One row per calendar month (YYYY-MM)
    { $group: {
        _id:         { $dateToString: { format: "%Y-%m", date: "$saleDate", timezone: "UTC" } },
        salesCount:  { $sum: 1 },
        revenue:     { $sum: "$salePrice" },
        averageSale: { $avg: "$salePrice" },
        minSale:     { $min: "$salePrice" },
        maxSale:     { $max: "$salePrice" } } },

    // 3. Round the average to cents
    { $set: { averageSale: { $round: ["$averageSale", 2] } } },

    // 4. Oldest month first
    { $sort: { _id: 1 } }
  ]).forEach(printjson);


  /*
   *  P2 — Salesperson revenue ranking
   *  Total revenue and number of sales per salesperson, highest first.
  */

  print("== P2 Salesperson revenue ranking ==");
  d.sales.aggregate([
    // 1. Only sales in the reporting window
    { $match: win },

    // 2. Totals per salesperson
    { $group: { _id: "$salesperson_REF", salesCount: { $sum: 1 }, revenue: { $sum: "$salePrice" } } },

    // 3. Highest revenue first (_id breaks ties)
    { $sort: { revenue: -1, _id: 1 } },

    // 4. Join to salespeople for the name (uses _id_ index)
    { $lookup: { from: "salespeople", localField: "_id", foreignField: "_id", as: "salesperson" } },
    { $unwind: "$salesperson" },

    // 5. Output shape
    { $project: {
        _id: 0,
        salespersonId: "$_id",
        salesperson:   { $concat: ["$salesperson.firstName", " ", "$salesperson.lastName"] },
        salesCount: 1,
        revenue:    1 } }
  ]).forEach(printjson);


  /* 
   *  P3 — Best-selling makes and models (all sales)
   *  Groups on vehicleSnapshot, so no $lookup to vehicles is needed.
   */

  print("== P3 Best-selling makes and models ==");
  d.sales.aggregate([
    // 1. Units sold and revenue per make/model
    { $group: {
        _id:          { make: "$vehicleSnapshot.make", model: "$vehicleSnapshot.model" },
        totalSold:    { $sum: 1 },
        totalRevenue: { $sum: "$salePrice" } } },

    // 2. Flatten the group key
    { $project: { _id: 0, make: "$_id.make", model: "$_id.model", totalSold: 1, totalRevenue: 1 } },

    // 3. Most units first; revenue, then name break ties
    { $sort: { totalSold: -1, totalRevenue: -1, make: 1, model: 1 } },

    // 4. Top 10
    { $limit: 10 }
  ]).forEach(printjson);


  /* 
   *  P4 — Available inventory by price band ($bucket)
   *  Bands: $0–20k, $20–40k, $40–60k, $60–100k; anything else goes to "Other".
   */

  print("== P4 Available inventory by price band ($bucket) ==");
  d.vehicles.aggregate([
    // 1. Available vehicles at this dealership
    { $match: { dealership_REF: H, status: "Available" } },

    // 2. Count, average price and total value per price band
    { $bucket: {
        groupBy: "$askingPrice",
        boundaries: [NumberDecimal("0"), NumberDecimal("20000"), NumberDecimal("40000"),
                     NumberDecimal("60000"), NumberDecimal("100000")],
        default: "Other",
        output: {
          vehicleCount:        { $sum: 1 },
          averagePrice:        { $avg: "$askingPrice" },
          totalInventoryValue: { $sum: "$askingPrice" } } } },

    // 3. Round the average to cents
    { $set: { averagePrice: { $round: ["$averagePrice", 2] } } }
  ]).forEach(printjson);


  /*
   *  P5 — Vehicles with the highest total service cost
   *  Top 10 vehicles by total spend, with the distinct service types done.
   */

  print("== P5 Highest total service costs ==");
  d.serviceRecords.aggregate([
    // 1. Totals per vehicle
    { $group: {
        _id:              "$vehicle_REF",
        services:         { $sum: 1 },
        totalServiceCost: { $sum: "$cost" },
        lastService:      { $max: "$serviceDate" },
        serviceTypes:     { $addToSet: "$serviceType" } } },

    // 2. Highest cost first, then keep the top 10 BEFORE the join (only 10 lookups)
    { $sort: { totalServiceCost: -1, _id: 1 } },
    { $limit: 10 },

    // 3. Join to vehicles for VIN, make and model (uses _id_ index)
    { $lookup: { from: "vehicles", localField: "_id", foreignField: "_id", as: "vehicle" } },
    { $unwind: "$vehicle" },

    // 4. Output shape
    { $project: {
        _id: 0,
        VIN:   "$vehicle.VIN",
        make:  "$vehicle.make",
        model: "$vehicle.model",
        services: 1, totalServiceCost: 1, lastService: 1, serviceTypes: 1 } }
  ]).forEach(printjson);
})();

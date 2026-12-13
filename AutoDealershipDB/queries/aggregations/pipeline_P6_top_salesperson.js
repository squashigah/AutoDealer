/* =============================================================================
 *  autoDealershipDB — P6 Top Salesperson by Cars Sold
 * -----------------------------------------------------------------------------
 *  Read-only.
 *    load("queries/aggregations/pipeline_P6_top_salesperson.js")
 *
 *  Purpose
 *    Rank every salesperson by number of cars sold, with full name, revenue
 *    and the make/model mix they sold. Covers ALL sales (no date window),
 *    unlike P2, which ranks by revenue for Jul–Oct 2026.
 *
 *  Ties
 *    $rank gives equal counts the same rank (1, 2, 2, 2, 2), so "top
 *    salesperson" is every row with rank 1, never an arbitrary $limit: 1.
 *
 *  Output
 *    P6a  leaderboard, one row per salesperson
 *    P6b  every car sold by the rank-1 salesperson(s)
 *
 *  Performance (explain)
 *    sales:    collection scan of 141 docs (expected: every sale is counted)
 *    $lookups: both use the _id_ index, no collection scans
 * ========================================================================== */

(() => {
  const d = db.getSiblingDB("autoDealershipDB");

  const leaderboard = [
    // 1. Join each sale to the vehicle it sold (only make and model needed)
    { $lookup: { from: "vehicles", localField: "vehicle_REF", foreignField: "_id", as: "vehicle",
                 pipeline: [{ $project: { _id: 0, make: 1, model: 1 } }] } },
    { $unwind: "$vehicle" },                       // inner join: drops a sale with no vehicle (0 today)

    // 2. Units and revenue per salesperson per make/model
    { $group: { _id: { sp: "$salesperson_REF", make: "$vehicle.make", model: "$vehicle.model" },
                units: { $sum: 1 }, revenue: { $sum: "$salePrice" } } },

    // 3. Roll up to one row per salesperson, keeping the model mix as an array
    { $group: { _id: "$_id.sp",
                carsSold:     { $sum: "$units" },
                totalRevenue: { $sum: "$revenue" },
                modelsSold:   { $push: { make: "$_id.make", model: "$_id.model", units: "$units" } } } },

    // 4. Tie-aware ranking by cars sold
    { $setWindowFields: { sortBy: { carsSold: -1 }, output: { rank: { $rank: {} } } } },

    // 5. Attach the salesperson's full name
    { $lookup: { from: "salespeople", localField: "_id", foreignField: "_id", as: "sp" } },
    { $unwind: "$sp" },

    // 6. Output shape; model mix sorted by units
    { $project: { _id: 0, rank: 1, salespersonId: "$_id",
                  salesperson:    { $concat: ["$sp.firstName", " ", "$sp.lastName"] },
                  carsSold: 1, totalRevenue: 1,
                  distinctModels: { $size: "$modelsSold" },
                  modelsSold:     { $sortArray: { input: "$modelsSold", sortBy: { units: -1, make: 1, model: 1 } } } } },

    // 7. By rank; within a tie, highest revenue first
    { $sort: { rank: 1, totalRevenue: -1 } }
  ];


  /*  P6a: leaderboard */

  print("== P6a Salesperson leaderboard by cars sold (all sales) ==");
  d.sales.aggregate(leaderboard).forEach(printjson);


  /* P6b: every car the top salesperson(s) sold */

  print("== P6b Top salesperson(s): rank 1, every car they sold ==");
  const top = d.sales.aggregate([...leaderboard, { $match: { rank: 1 } }]).toArray();
  top.forEach(t => {
    printjson({ rank: t.rank, salesperson: t.salesperson, carsSold: t.carsSold, totalRevenue: t.totalRevenue });
    d.sales.aggregate([
      { $match: { salesperson_REF: t.salespersonId } },
      { $lookup: { from: "vehicles", localField: "vehicle_REF", foreignField: "_id", as: "v" } },
      { $unwind: "$v" },
      { $project: { _id: 0, saleDate: 1, make: "$v.make", model: "$v.model", year: "$v.year", VIN: "$v.VIN", salePrice: 1 } },
      { $sort: { saleDate: 1 } }
    ]).forEach(printjson);
  });
})();

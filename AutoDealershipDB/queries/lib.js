/* =============================================================================
 *  autoDealershipDB — Shared Query Helpers
 * -----------------------------------------------------------------------------
 *  Load this first:  load("queries/lib.js")
 *
 *  Provides:
 *    Sample IDs         looked up by natural keys (name, VIN), so the
 *                       scripts run against the real data
 *    runTransaction()   runs a function inside one multi-document transaction
 *    refreshRecentServices()  rebuilds a vehicle's embedded recentServices
 *
 *  Variable          Looked up by                     Used in
 *  ----------------  -------------------------------  ----------------------
 *  dealershipId      Harewood Auto Group              Q1, Q5–Q7, Q16, Q18
 *  customerId        Sarah Walker                     Q2, Q3
 *  salespersonId     Lucia Caminos                    Q13, Q14
 *  vehicleId         VIN 5YJ3E1EA7NF123456 (Tesla)    Q9
 *  serviceVehicleId  VIN CSTA4850000000001            Q4, Q8, Q12
 *  saleId            Sarah Walker's sale              Q3
 * ========================================================================== */


/*
 *  Sample IDs
 */

var dealershipId     = db.dealerships.findOne({ name: "Harewood Auto Group" })._id;
var customerId       = db.customers.findOne({ firstName: "Sarah", lastName: "Walker" })._id;
var salespersonId    = db.salespeople.findOne({ firstName: "Lucia", lastName: "Caminos" })._id;
var vehicleId        = db.vehicles.findOne({ VIN: "5YJ3E1EA7NF123456" })._id;   // available Tesla Model 3
var serviceVehicleId = db.vehicles.findOne({ VIN: "CSTA4850000000001" })._id;   // vehicle with service history
var saleId           = db.sales.findOne({ customer_REF: customerId })._id;


/* 
 *  runTransaction(work)
 *  Runs work(txdb) in one transaction: all writes commit together or none do.
 */

function runTransaction(work) {
  const session = db.getMongo().startSession();
  try {
    session.withTransaction(() => {
      const txdb = session.getDatabase(db.getName());
      work(txdb);
    }, {
      readPreference: "primary",
      readConcern:    { level: "snapshot" },
      writeConcern:   { w: "majority" }
    });
  } finally {
    session.endSession();
  }
}


/*
 *  refreshRecentServices(txdb, vehicleId)
 *  Rebuilds the vehicle's embedded recentServices (latest 3) from the full
 *  serviceRecords history. Sort matches idx_service_vehicle_date.
 */

function refreshRecentServices(txdb, selectedVehicleId) {
  const summaries = txdb.serviceRecords
    .find({ vehicle_REF: selectedVehicleId }, { _id: 1, serviceDate: 1, serviceType: 1 })
    .sort({ serviceDate: -1, _id: -1 })
    .limit(3)
    .toArray()
    .map(r => ({ serviceRecord_REF: r._id, serviceDate: r.serviceDate, serviceType: r.serviceType }));

  const res = txdb.vehicles.updateOne({ _id: selectedVehicleId }, { $set: { recentServices: summaries } });
  if (res.matchedCount !== 1) throw new Error("Vehicle does not exist.");
}

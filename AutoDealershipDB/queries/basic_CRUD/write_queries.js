/* =============================================================================
 *  autoDealershipDB — Write Queries (Q9–Q13, Q15, Q16)
 * -----------------------------------------------------------------------------
 *  WARNING: these statements WRITE to the database.
 *  Run in mongosh after:  load("queries/lib.js");  ALLOW_WRITES = true;
 *  Prefer running them against a separate test database.
 *
 *  ID   Collection(s)             Operation                          Type
 *  ---  ------------------------  ---------------------------------  -----------
 *  Q9   vehicles                  Update asking price                update
 *  Q10  sales, vehicles           Record a sale, mark vehicle Sold   transaction
 *  Q11  customers                 Add or update a customer           upsert
 *  Q12  serviceRecords, vehicles  Add a service, raise mileage       transaction
 *  Q13  salespeople               Update contact details             update
 *  Q15  serviceRecords, vehicles  Delete a service record            transaction
 *  Q16  vehicles                  Add a vehicle to inventory         insert
 *
 *  Q10, Q12 and Q15 are functions: loading the file does not run them.
 *  Example calls are commented out under each one.
 * ========================================================================== */

if (typeof ALLOW_WRITES === "undefined" || ALLOW_WRITES !== true) throw new Error("Set ALLOW_WRITES = true to run these writes.");


/* 
 *  Q9 — Update an available vehicle's asking price
 *  The status filter means a Sold vehicle is never repriced.
 */

db.vehicles.updateOne(
  { _id: vehicleId, status: "Available" },
  { $set: { askingPrice: NumberDecimal("37500.00") } }
);


/*
 *  Q10 — Record a sale and mark the vehicle Sold (transaction)
 *  Checks the vehicle is Available and that the salesperson works at the
 *  vehicle's dealership. Stores snapshots of the customer and vehicle as they
 *  were at the time of sale.
 */

function recordSale({ vehicleId, customerId, salespersonId, salePrice, payment }) {
  runTransaction(txdb => {
    const vehicle = txdb.vehicles.findOne({ _id: vehicleId, status: "Available" });
    if (!vehicle) throw new Error("Vehicle is missing or already sold.");

    const customer    = txdb.customers.findOne({ _id: customerId });
    const salesperson = txdb.salespeople.findOne({ _id: salespersonId, dealership_REF: vehicle.dealership_REF });
    const dealership  = txdb.dealerships.findOne({ _id: vehicle.dealership_REF });
    if (!customer || !salesperson || !dealership) throw new Error("Missing reference or incorrect dealership assignment.");

    const r = txdb.vehicles.updateOne({ _id: vehicleId, status: "Available" }, { $set: { status: "Sold" } });
    if (r.matchedCount !== 1) throw new Error("Vehicle is no longer available.");

    txdb.sales.insertOne({
      _id: ObjectId(),
      saleDate: new Date(),
      salePrice,
      vehicle_REF:     vehicle._id,
      customer_REF:    customer._id,
      salesperson_REF: salesperson._id,
      dealership_REF:  dealership._id,   // dealership at the time of sale
      payment,
      customerSnapshot: { firstName: customer.firstName, lastName: customer.lastName },
      vehicleSnapshot:  { VIN: vehicle.VIN, make: vehicle.make, model: vehicle.model, year: vehicle.year }
    });
  });
}

// recordSale({ vehicleId, customerId, salespersonId, salePrice: NumberDecimal("37000.00"),
//              payment: { method: "Financing", referenceNumber: "FIN-2026-0016" } });


/*
 *  Q11 — Add or update a customer profile (upsert by _id)
 *  The phone number must be unused: idx_customers_phone is unique.
 */

var newCustomerId = ObjectId();

db.customers.updateOne(
  { _id: newCustomerId },
  {
    $set: {
      firstName: "Jordan",
      lastName:  "Lee",
      phone:     "+12505559103",
      email:     "jordan.lee@example.com",
      address:   { street: "25 Cedar Lane", city: "Nanaimo", province: "BC", postalCode: "V9R 4K2" }
    }
  },
  { upsert: true }
);


/*
 *  Q12 — Add a service record (transaction)
 *  Raises the vehicle's mileage with $max (never lowers it) and rebuilds the
 *  embedded recentServices. One mileage value feeds both writes.
 */

function addService({ vehicleId, serviceDate, serviceType, description, cost, mileageAtServiceKm }) {
  const m = NumberInt(mileageAtServiceKm);

  runTransaction(txdb => {
    if (!txdb.vehicles.findOne({ _id: vehicleId }, { _id: 1 })) throw new Error("Vehicle does not exist.");

    txdb.serviceRecords.insertOne({
      _id: ObjectId(),
      vehicle_REF: vehicleId,
      serviceDate,
      serviceType,
      description,
      cost,
      mileageAtServiceKm: m
    });
    txdb.vehicles.updateOne({ _id: vehicleId }, { $max: { mileageKm: m } });
    refreshRecentServices(txdb, vehicleId);
  });
}

// addService({ vehicleId: serviceVehicleId, serviceDate: ISODate("2026-11-20T00:00:00Z"), serviceType: "Tire Rotation",
//              description: "Rotated tires and checked tire pressure.", cost: NumberDecimal("79.99"), mileageAtServiceKm: 42300 });


/* 
 *  Q13 — Update a salesperson's contact details
 */

db.salespeople.updateOne(
  { _id: salespersonId },
  { $set: { phone: "+12505559105" } }
);


/*
 *  Q15 — Delete an incorrect service record (transaction)
 *  Rebuilds recentServices. Mileage is not lowered.
 */

function deleteService({ serviceRecordId, vehicleId }) {
  runTransaction(txdb => {
    const r = txdb.serviceRecords.deleteOne({ _id: serviceRecordId, vehicle_REF: vehicleId });
    if (r.deletedCount !== 1) throw new Error("Service record does not exist for this vehicle.");
    refreshRecentServices(txdb, vehicleId);
  });
}


/* 
 *  Q16 — Add a vehicle to inventory
 *  The dealership must exist; the unique VIN index rejects duplicates.
 */

if (!db.dealerships.findOne({ _id: dealershipId })) throw new Error("Dealership does not exist.");

db.vehicles.insertOne({
  _id:            ObjectId(),
  VIN:            "1FTFW1E5XRFA12346",
  make:           "Ford",
  model:          "F-150",
  year:           NumberInt(2024),
  askingPrice:    NumberDecimal("45000.00"),
  mileageKm:      NumberInt(0),
  condition:      "New",
  status:         "Available",
  vehicleType:    "truck",
  powertrainType: "gas",
  dealership_REF: dealershipId,
  specifications: { towingCapacityKg: NumberInt(3500) },
  features:       ["heated seats", "backup camera"],
  recentServices: []
});

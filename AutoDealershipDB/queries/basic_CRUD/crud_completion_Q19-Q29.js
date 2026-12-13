/* =============================================================================
 *  autoDealershipDB — CRUD Completion (Q19–Q29)
 * -----------------------------------------------------------------------------
 *  With Q1–Q18, every collection now has Create, Read, Update and Delete.
 *  Loading this file performs NO writes: every operation is a function of a
 *  database handle, so the same code runs against a test database or, only
 *  when called on purpose, against production.
 *
 *  CRUD coverage ([brackets] = operation defined in another file)
 *
 *  Collection      Create  Read    Update  Delete
 *  --------------  ------  ------  ------  ------
 *  dealerships     Q19     Q20     Q21     Q22
 *  vehicles        [Q16]   [Q1]    [Q9]    Q23
 *  customers       [Q11]   [Q17]   [Q11]   Q24
 *  salespeople     Q25     [Q5]    [Q13]   Q26
 *  sales           [Q10]   [Q2]    Q27     Q28
 *  serviceRecords  [Q12]   [Q4]    Q29     [Q15]
 *
 *  Delete rule: nothing is deleted while another document still references
 *  it, so no delete can leave an orphaned reference. Multi-document changes
 *  run in one transaction.
 *
 * ========================================================================== */

function crudOps(dbh) {

  //helpers

  const runTx = work => {
    const s = dbh.getMongo().startSession();
    try {
      s.withTransaction(() => work(s.getDatabase(dbh.getName())),
        { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
    } finally { s.endSession(); }
  };

  const refreshRecentServices = (txdb, vehicleId) => {
    const sums = txdb.serviceRecords.find({ vehicle_REF: vehicleId }, { _id: 1, serviceDate: 1, serviceType: 1 })
      .sort({ serviceDate: -1, _id: -1 }).limit(3).toArray()
      .map(r => ({ serviceRecord_REF: r._id, serviceDate: r.serviceDate, serviceType: r.serviceType }));
    if (txdb.vehicles.updateOne({ _id: vehicleId }, { $set: { recentServices: sums } }).matchedCount !== 1)
      throw new Error("Vehicle does not exist.");
  };

  return {

    //dealerships

    // Q19 — Create a dealership.
    // Production has one dealership (Harewood Auto Group); this runs only in the test database.
    createDealership({ name, phone, email, address }) {
      const _id = ObjectId();
      dbh.dealerships.insertOne({ _id, name, phone, email, address });
      return _id;
    },

    // Q20 — Read a dealership profile.
    getDealership(dealershipId) {
      return dbh.dealerships.findOne({ _id: dealershipId }, { _id: 1, name: 1, phone: 1, email: 1, address: 1 });
    },

    // Q21 — Update dealership contact details.
    // Only the fields supplied change; the referenced _id never changes.
    updateDealershipContact(dealershipId, { phone, email, address }) {
      const set = {};
      if (phone !== undefined) set.phone = phone;
      if (email !== undefined) set.email = email;
      if (address !== undefined) set.address = address;
      if (!Object.keys(set).length) throw new Error("Nothing to update.");
      const r = dbh.dealerships.updateOne({ _id: dealershipId }, { $set: set });
      if (r.matchedCount !== 1) throw new Error("Dealership does not exist.");
      return r.modifiedCount;
    },

    // Q22 — Delete a dealership, only if no vehicle, salesperson or sale references it.
    deleteDealership(dealershipId) {
      runTx(txdb => {
        const refs = txdb.vehicles.countDocuments({ dealership_REF: dealershipId })
                   + txdb.salespeople.countDocuments({ dealership_REF: dealershipId })
                   + txdb.sales.countDocuments({ dealership_REF: dealershipId });
        if (refs) throw new Error("Dealership is still referenced by " + refs + " document(s).");
        if (txdb.dealerships.deleteOne({ _id: dealershipId }).deletedCount !== 1) throw new Error("Dealership does not exist.");
      });
    },

    //vehicles

    // Q23 — Remove a vehicle entered in error.
    // Only while it is Available with no sale and no service history; sold or serviced vehicles are kept.
    deleteVehicle(vehicleId) {
      runTx(txdb => {
        if (txdb.sales.countDocuments({ vehicle_REF: vehicleId })) throw new Error("Vehicle has a sale; it cannot be deleted.");
        if (txdb.serviceRecords.countDocuments({ vehicle_REF: vehicleId })) throw new Error("Vehicle has service history; it cannot be deleted.");
        if (txdb.vehicles.deleteOne({ _id: vehicleId, status: "Available" }).deletedCount !== 1)
          throw new Error("Vehicle does not exist or is not Available.");
      });
    },

    //customers

    // Q24 — Delete a customer, only if no sale references them.
    deleteCustomer(customerId) {
      runTx(txdb => {
        if (txdb.sales.countDocuments({ customer_REF: customerId })) throw new Error("Customer has purchases; it cannot be deleted.");
        if (txdb.customers.deleteOne({ _id: customerId }).deletedCount !== 1) throw new Error("Customer does not exist.");
      });
    },

    // salespeople

    // Q25 — Hire a salesperson at an existing dealership.
    createSalesperson({ firstName, lastName, email, phone, position, hireDate, dealershipId, address }) {
      if (!dbh.dealerships.findOne({ _id: dealershipId }, { _id: 1 })) throw new Error("Dealership does not exist.");
      const doc = { _id: ObjectId(), firstName, lastName, email, phone, position, hireDate, dealership_REF: dealershipId };
      if (address) doc.address = address;
      dbh.salespeople.insertOne(doc);
      return doc._id;
    },

    // Q26 — Delete a salesperson, only if they have no sales
    // (sales.salesperson_REF must keep resolving for Q14 and P2).
    deleteSalesperson(salespersonId) {
      runTx(txdb => {
        if (txdb.sales.countDocuments({ salesperson_REF: salespersonId })) throw new Error("Salesperson has sales; it cannot be deleted.");
        if (txdb.salespeople.deleteOne({ _id: salespersonId }).deletedCount !== 1) throw new Error("Salesperson does not exist.");
      });
    },

    //sales

    // Q27 — Correct a sale's payment details.
    // Price, date, references and snapshots are historical and cannot be edited here.
    updateSalePayment(saleId, { method, referenceNumber }) {
      const set = {};
      if (method !== undefined) set["payment.method"] = method;
      if (referenceNumber !== undefined) set["payment.referenceNumber"] = referenceNumber;
      if (!Object.keys(set).length) throw new Error("Nothing to update.");
      const r = dbh.sales.updateOne({ _id: saleId }, { $set: set });
      if (r.matchedCount !== 1) throw new Error("Sale does not exist.");
      return r.modifiedCount;
    },

    // Q28 — Void a sale recorded in error (the reverse of Q10, in one transaction):
    // delete the sale and return the vehicle to Available.
    voidSale(saleId) {
      runTx(txdb => {
        const sale = txdb.sales.findOne({ _id: saleId }, { vehicle_REF: 1 });
        if (!sale) throw new Error("Sale does not exist.");
        if (txdb.vehicles.updateOne({ _id: sale.vehicle_REF, status: "Sold" }, { $set: { status: "Available" } }).matchedCount !== 1)
          throw new Error("Sold vehicle for this sale not found.");
        txdb.sales.deleteOne({ _id: saleId });
      });
    },

    //serviceRecords

    // Q29 — Correct a service record's type, description or cost, then rebuild
    // the vehicle's recentServices. Date and mileage cannot be edited here.
    updateServiceRecord(serviceRecordId, { serviceType, description, cost }) {
      const set = {};
      if (serviceType !== undefined) set.serviceType = serviceType;
      if (description !== undefined) set.description = description;
      if (cost !== undefined) set.cost = cost;
      if (!Object.keys(set).length) throw new Error("Nothing to update.");
      runTx(txdb => {
        const rec = txdb.serviceRecords.findOne({ _id: serviceRecordId }, { vehicle_REF: 1 });
        if (!rec) throw new Error("Service record does not exist.");
        txdb.serviceRecords.updateOne({ _id: serviceRecordId }, { $set: set });
        refreshRecentServices(txdb, rec.vehicle_REF);
      });
    }
  };
}

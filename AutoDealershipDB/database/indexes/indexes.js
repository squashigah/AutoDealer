/* =============================================================================
 *  autoDealershipDB — Index Definitions
 * -----------------------------------------------------------------------------
 *
 *  Collection      Index                        Usage   Used by
 *  --------------  ---------------------------  ------  -----------------------
 *  vehicles        unique_vehicle_vin                2  VIN uniqueness rule
 *  vehicles        idx_inventory_esr_cover           4  Q1 (covered query)
 *  vehicles        idx_vehicle_features              0  Q6 (planner rejects)
 *  customers       idx_customers_name                0  Q17
 *  customers       idx_customers_phone               0  Q17
 *  sales           unique_sale_vehicle             292  One sale per vehicle
 *  sales           idx_sales_dealership_date         0  Q18
 *  sales           idx_sales_customer_date           0  Q2
 *  sales           idx_sales_date                    5  Q14
 *  serviceRecords  idx_service_vehicle_date        584  Q4, Q12, Q15
 *  serviceRecords  description_text                  2  Text search
 *
 *  salespeople and dealerships use only the default _id index.
 * ========================================================================== */


// vehicles

// Business rule: each VIN must be unique
db.vehicles.createIndex(
  { VIN: 1 },
  { name: "unique_vehicle_vin", unique: true }
);

// Q1: inventory search (ESR order; covers the query, so no document fetch)
db.vehicles.createIndex(
  {
    dealership_REF: 1, status: 1,          // Equality
    make: 1, model: 1,
    askingPrice: 1,                        // Sort / Range
    _id: 1, year: 1, VIN: 1, mileageKm: 1  // Projected fields (covering)
  },
  { name: "idx_inventory_esr_cover" }
);

// Q6: feature search (multikey index)
// REVIEW: not used yet; the query planner prefers another plan
db.vehicles.createIndex(
  { features: 1 },
  { name: "idx_vehicle_features" }
);


// customers
 
// Q17: look up customers by name (one branch of the $or)
db.customers.createIndex(
  { firstName: 1, lastName: 1 },
  { name: "idx_customers_name" }
);

// Q17: look up customers by phone (the other branch of the $or); also unique
db.customers.createIndex(
  { phone: 1 },
  { name: "idx_customers_phone", unique: true }
);


// sales 

// Business rule: a vehicle can be sold only once
db.sales.createIndex(
  { vehicle_REF: 1 },
  { name: "unique_sale_vehicle", unique: true }
);

// Q18: a dealership's sales in a date range (ESR: dealership, then date)
db.sales.createIndex(
  { dealership_REF: 1, saleDate: -1 },
  { name: "idx_sales_dealership_date" }
);

// Q2: a customer's purchase history (141 keys examined -> 1)
db.sales.createIndex(
  { customer_REF: 1, saleDate: -1 },
  { name: "idx_sales_customer_date" }
);

// Q14: sales by date (fallback when no dealership/customer filter)
db.sales.createIndex(
  { saleDate: 1 },
  { name: "idx_sales_date" }
);


// serviceRecords


// Q4, Q12, Q15: a vehicle's service history, newest first
db.serviceRecords.createIndex(
  { vehicle_REF: 1, serviceDate: -1, _id: -1 },
  { name: "idx_service_vehicle_date" }
);

// Keyword search on service descriptions ($text)
db.serviceRecords.createIndex(
  { description: "text" },
  { name: "description_text" }
);

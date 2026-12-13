/* =============================================================================
 *  autoDealershipDB — Schema Validation ($jsonSchema)
 * -----------------------------------------------------------------------------
 *
 *  Collection      Docs   Required fields
 *  --------------  -----  -----------------------------------------------------
 *  dealerships         1  name, phone, email, address
 *  vehicles          292  VIN, make, model, year, askingPrice, mileageKm,
 *                         condition, status, vehicleType, powertrainType,
 *                         dealership_REF, specifications, features,
 *                         recentServices
 *  customers         181  firstName, lastName, phone
 *  salespeople         5  firstName, lastName, email, phone, position,
 *                         hireDate, dealership_REF
 *  sales             141  saleDate, salePrice, vehicle_REF, customer_REF,
 *                         salesperson_REF, dealership_REF*, payment,
 *                         customerSnapshot, vehicleSnapshot
 *  serviceRecords   1118  vehicle_REF, serviceDate, serviceType, cost,
 *                         mileageAtServiceKm
 *
 *  * dealership_REF on sales is required only when salesRequireDealership is
 *    true. All 141 sales already have it, so true is safe.
 *
 *  Every collection uses:
 *    additionalProperties: false   no undeclared fields
 *    validationLevel: "strict"     applies to all inserts and updates
 *    validationAction: "error"     invalid writes are rejected
 *
 *  Usage (mongosh):
 *    load("database/schemas/validators.js");
 *    applyValidators({ salesRequireDealership: true });
 *    applyValidators({ only: ["sales"] });   // apply to selected collections
 *
 * ========================================================================== */


//Shared field rules

const fieldRules = {
  id:            { bsonType: "objectId" },
  text:          { bsonType: "string", minLength: 1, maxLength: 80 },
  phone:         { bsonType: "string", pattern: "^\\+1[0-9]{10}$" },                // +1XXXXXXXXXX
  email:         { bsonType: "string", maxLength: 254,
                   pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$" },
  vin:           { bsonType: "string", pattern: "^[A-HJ-NPR-Z0-9]{17}$" },          // 17 chars, no I/O/Q
  year:          { bsonType: "int", minimum: 1981, maximum: 2100 },                // 17-char VIN era
  money:         { bsonType: "decimal", minimum: 0 },                              // Decimal128: exact currency
  mileage:       { bsonType: "int", minimum: 0 },
  date:          { bsonType: "date" },
  specification: { bsonType: ["int", "long", "double", "decimal"], minimum: 0 }
};

// Embedded Canadian address (dealerships, customers, salespeople)
const addressSchema = {
  bsonType: "object",
  additionalProperties: false,
  required: ["street", "city", "province", "postalCode"],
  properties: {
    street:     { bsonType: "string", minLength: 1, maxLength: 120 },
    city:       fieldRules.text,
    province:   { bsonType: "string",
                  enum: ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] },
    postalCode: { bsonType: "string", pattern: "^[A-Z][0-9][A-Z] [0-9][A-Z][0-9]$" }  // A1A 1A1
  }
};


//  dealerships


const dealershipsSchema = {
  bsonType: "object",
  additionalProperties: false,
  required: ["_id", "name", "phone", "email", "address"],
  properties: {
    _id:     fieldRules.id,
    name:    fieldRules.text,
    phone:   fieldRules.phone,
    email:   fieldRules.email,
    address: addressSchema
  }
};


//  vehicles

const vehiclesSchema = {
  bsonType: "object",
  additionalProperties: false,
  required: ["_id", "VIN", "make", "model", "year", "askingPrice", "mileageKm",
             "condition", "status", "vehicleType", "powertrainType", "dealership_REF",
             "specifications", "features", "recentServices"],
  properties: {
    _id:            fieldRules.id,
    VIN:            fieldRules.vin,
    make:           fieldRules.text,
    model:          fieldRules.text,
    year:           fieldRules.year,
    askingPrice:    fieldRules.money,
    mileageKm:      fieldRules.mileage,
    condition:      { bsonType: "string", enum: ["New", "Used"] },
    status:         { bsonType: "string", enum: ["Available", "Sold"] },
    vehicleType:    { bsonType: "string", enum: ["car", "truck", "suv", "van"] },
    powertrainType: { bsonType: "string", enum: ["gas", "diesel", "electric", "hybrid", "plug-in hybrid"] },
    dealership_REF: fieldRules.id,                                     // 1:many  dealership -> vehicles

    // Optional specs (attribute pattern: only what applies to this vehicle)
    specifications: {
      bsonType: "object",
      additionalProperties: false,
      properties: {
        batteryCapacityKWh: fieldRules.specification,
        batteryRangeKm:     fieldRules.specification,
        towingCapacityKg:   fieldRules.specification
      }
    },

    // Many:many vehicles <-> features (bounded, no duplicates)
    features: { bsonType: "array", maxItems: 50, uniqueItems: true, items: fieldRules.text },

    // Subset pattern: latest 3 services embedded; full history in serviceRecords
    recentServices: {
      bsonType: "array",
      maxItems: 3,
      items: {
        bsonType: "object",
        additionalProperties: false,
        required: ["serviceRecord_REF", "serviceDate", "serviceType"],
        properties: {
          serviceRecord_REF: fieldRules.id,
          serviceDate:       fieldRules.date,
          serviceType:       fieldRules.text
        }
      }
    }
  }
};


//  customers

const customersSchema = {
  bsonType: "object",
  additionalProperties: false,
  required: ["_id", "firstName", "lastName", "phone"],
  properties: {
    _id:       fieldRules.id,
    firstName: fieldRules.text,
    lastName:  fieldRules.text,
    phone:     fieldRules.phone,        // unique index: idx_customers_phone
    email:     fieldRules.email,        // optional
    address:   addressSchema            // optional
  }
};


//  salespeople


const salespeopleSchema = {
  bsonType: "object",
  additionalProperties: false,
  required: ["_id", "firstName", "lastName", "email", "phone", "position", "hireDate", "dealership_REF"],
  properties: {
    _id:            fieldRules.id,
    firstName:      fieldRules.text,
    lastName:       fieldRules.text,
    email:          fieldRules.email,
    phone:          fieldRules.phone,
    position:       fieldRules.text,
    hireDate:       fieldRules.date,
    dealership_REF: fieldRules.id,      // 1:many  dealership -> salespeople
    address:        addressSchema       // optional
  }
};


//  sales


function salesSchema(requireDealership) {
  const required = ["_id", "saleDate", "salePrice", "vehicle_REF", "customer_REF", "salesperson_REF",
                    "payment", "customerSnapshot", "vehicleSnapshot"];
  if (requireDealership) required.splice(6, 0, "dealership_REF");

  return {
    bsonType: "object",
    additionalProperties: false,
    required,
    properties: {
      _id:             fieldRules.id,
      saleDate:        fieldRules.date,
      salePrice:       fieldRules.money,
      vehicle_REF:     fieldRules.id,   // 1:1  vehicle -> sale (unique index: unique_sale_vehicle)
      customer_REF:    fieldRules.id,   // 1:many  customer -> sales
      salesperson_REF: fieldRules.id,   // 1:many  salesperson -> sales
      dealership_REF:  fieldRules.id,   // dealership at the time of sale

      payment: {
        bsonType: "object",
        additionalProperties: false,
        required: ["method"],
        properties: {
          method:          { bsonType: "string", enum: ["Cash", "Financing", "Bank Transfer"] },
          referenceNumber: { bsonType: "string", minLength: 1, maxLength: 120 }
        }
      },

      // Snapshots keep the details as they were at the time of sale
      customerSnapshot: {
        bsonType: "object",
        additionalProperties: false,
        required: ["firstName", "lastName"],
        properties: {
          firstName: fieldRules.text,
          lastName:  fieldRules.text
        }
      },
      vehicleSnapshot: {
        bsonType: "object",
        additionalProperties: false,
        required: ["VIN", "make", "model", "year"],
        properties: {
          VIN:   fieldRules.vin,
          make:  fieldRules.text,
          model: fieldRules.text,
          year:  fieldRules.year
        }
      }
    }
  };
}


//  serviceRecords


const serviceRecordsSchema = {
  bsonType: "object",
  additionalProperties: false,
  required: ["_id", "vehicle_REF", "serviceDate", "serviceType", "cost", "mileageAtServiceKm"],
  properties: {
    _id:                fieldRules.id,
    vehicle_REF:        fieldRules.id,  // 1:many  vehicle -> serviceRecords
    serviceDate:        fieldRules.date,
    serviceType:        fieldRules.text,
    description:        { bsonType: "string", minLength: 1, maxLength: 1000 },  // text index: description_text
    cost:               fieldRules.money,
    mileageAtServiceKm: fieldRules.mileage
  }
};


//  Apply

function schemas(salesRequireDealership) {
  return {
    dealerships:    dealershipsSchema,
    vehicles:       vehiclesSchema,
    customers:      customersSchema,
    salespeople:    salespeopleSchema,
    sales:          salesSchema(salesRequireDealership),
    serviceRecords: serviceRecordsSchema
  };
}

// Checks existing documents first; skips a collection if any document would fail
function applyValidators({ salesRequireDealership = true, only = null } = {}) {
  for (const [name, schema] of Object.entries(schemas(salesRequireDealership))) {
    if (only && !only.includes(name)) continue;

    const bad = db[name].countDocuments({ $nor: [{ $jsonSchema: schema }] });
    if (bad > 0) {
      print(`SKIP ${name}: ${bad} existing documents would fail`);
      continue;
    }

    const result = db.runCommand({
      collMod: name,
      validator: { $jsonSchema: schema },
      validationLevel: "strict",
      validationAction: "error"
    });
    print(`${name}: ${result.ok === 1 ? "OK" : JSON.stringify(result)}`);
  }
}

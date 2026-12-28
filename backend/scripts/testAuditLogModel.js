require("dotenv").config()

const mongoose = require("mongoose")

const assert = require("node:assert/strict")

const { randomUUID } = require("node:crypto")

const AuditLog = require("../models/auditLogModel")

const COMPANY_A = "6b104797ecddcf8752e36ca4"

const ADMIN_A = "6b104797ecddcf8752e36ca5"

const EMPLOYEE_A = "6b2a367664d2a0866d8d7c12"

const testEventId = randomUUID()

let validatedDatabase = false

// ==================== TEST DATA ====================

const tenantEvent = {

    scope: "tenant",

    companyId: COMPANY_A,

    actorType: "user",

    actorUserId: ADMIN_A,

    actorRole: "company_admin",

    actorCompanyId: COMPANY_A,

    action: "user.update_role",

    outcome: "success",

    resourceType: "user",

    resourceId: EMPLOYEE_A,

    source: "http",

    requestId: randomUUID(),

    method: "PATCH",

    route: "/api/users/:id/role",

    statusCode: 200,

    details: {

        previousRole: "customer",

        newRole: "dispatcher"

    }
}

const anonymousEvent = {

    scope: "platform",

    actorType: "anonymous",

    action: "auth.login",

    outcome: "failure",

    reasonCode: "invalid_credentials",

    source: "http",

    requestId: randomUUID(),

    method: "POST",

    route: "/api/auth/login",

    statusCode: 401

}

// ==================== TEST HELPERS ====================

const expectInvalid = async data => {

    await assert.rejects(async () => {

        const log = new AuditLog(data)

        await log.validate()

    })
}

// ==================== RUN TESTS ====================

const runTests = async () => {

    if (process.env.NODE_ENV === "production") {

        throw new Error(

            "Do not execute audit fixture tests in production"

        )
    }

    // ==================== CONNECT DATABASE ====================

    await mongoose.connect(

        process.env.CONNECTION_STRING,

        {

            autoIndex: false,

            autoCreate: false

        }

    )

    assert.equal(

        mongoose.connection.name,

        "FleetOs",

        "Incorrect test database"

    )

    validatedDatabase = true

    // ==================== TEST 1: INDEXES ====================

    const collections = await mongoose.connection.db

        .listCollections({

            name: "auditlogs"

        }).toArray()

    if (!collections.length) {

        await AuditLog.createCollection()
    }

    await AuditLog.createIndexes()

    const indexes = await AuditLog.collection.indexes()

    const requiredIndexes = [

        "_id_",

        "unique_audit_event",

        "audit_company_history",

        "audit_global_history",

        "audit_actor_history",

        "audit_action_history",

        "audit_outcome_history",

        "audit_resource_history",

        "audit_request_correlation"

    ]

    for (const name of requiredIndexes) {

        assert.ok(

            indexes.some(index => index.name === name),

            `Missing index: ${name}`

        )
    }

    // Verify index definitions against the schema.

    for (const [keys, options] of AuditLog.schema.indexes()) {

        const index = indexes.find(

            item => item.name === options.name

        )

        assert.deepEqual(index.key, keys)

        if (options.unique) {

            assert.equal(index.unique, true)
        }
    }

    const requestIndex = indexes.find(

        index => index.name === "audit_request_correlation"

    )

    assert.deepEqual(

        requestIndex.partialFilterExpression,

        {

            requestId: {

                $type: "string"

            }
        }

    )

    assert.ok(

        !indexes.some(index =>

            Object.hasOwn(index, "expireAfterSeconds")

        ),

        "Unexpected automatic audit log expiration"

    )

    console.table(

        indexes.map(index => ({

            name: index.name,

            keys: JSON.stringify(index.key),

            unique: index.unique === true

        }))

    )

    console.log(

        "[PASS] Audit log collection and all 9 required indexes"

    )

    // ==================== TEST 2: MODEL VALIDATION ====================

    const tenantLog = new AuditLog(tenantEvent)

    await tenantLog.validate()

    const anonymousLog = new AuditLog(anonymousEvent)

    await anonymousLog.validate()

    const platformAdminLog = new AuditLog({

        ...tenantEvent,

        actorUserId: new mongoose.Types.ObjectId(),

        actorRole: "super_admin",

        actorCompanyId: null,

        action: "company.deactivate",

        resourceType: "company",

        resourceId: COMPANY_A,

        route: "/api/companies/:id/deactivate",

        details: {

            previousIsActive: true,

            newIsActive: false

        }

    })

    await platformAdminLog.validate()

    // Cross-tenant actor.

    await expectInvalid({

        ...tenantEvent,

        actorCompanyId: new mongoose.Types.ObjectId()

    })

    // Anonymous events cannot claim tenant ownership.

    await expectInvalid({

        ...anonymousEvent,

        scope: "tenant",

        companyId: COMPANY_A

    })

    // Failure must include a reason code.

    await expectInvalid({

        ...anonymousEvent,

        reasonCode: null

    })

    // HTTP event requires request identification.

    await expectInvalid({

        ...tenantEvent,

        requestId: null

    })

    // Inconsistent success status.

    await expectInvalid({

        ...tenantEvent,

        statusCode: 403

    })

    // Sensitive fields must not be accepted.

    await expectInvalid({

        ...tenantEvent,

        password: "test-secret"

    })

    // Restricted metadata cannot contain tokens.

    await expectInvalid({

        ...tenantEvent,

        details: {

            accessToken: "test-secret"

        }

    })

    console.log(

        "[PASS] Tenant, platform, actor, outcome and sensitive field validation"

    )

    // ==================== TEST 3: APPEND-ONLY PROTECTION ====================

    const fixtureData = {

        eventId: testEventId,

        scope: "platform",

        actorType: "system",

        action: "system.audit_model_test",

        outcome: "success",

        source: "script"

    }

    const fixture = await AuditLog.create(fixtureData)

    assert.ok(fixture._id)

    // Duplicate event IDs must be rejected by MongoDB.

    await assert.rejects(

        AuditLog.create(fixtureData),

        error => error.code === 11000

    )

    // Update protection.

    await assert.rejects(

        AuditLog.updateOne(

            { _id: fixture._id },

            {

                $set: {

                    action: "system.changed"

                }
            }

        ).exec(),

        /Audit logs are append-only/

    )

    // Delete protection.

    await assert.rejects(

        AuditLog.deleteOne({

            _id: fixture._id

        }).exec(),

        /Audit logs are append-only/

    )

    // Existing document save protection.

    fixture.action = "system.changed"

    await assert.rejects(

        fixture.save(),

        /Audit logs are append-only/

    )

    const stored = await AuditLog.findById(fixture._id)

    assert.equal(

        stored.action,

        "system.audit_model_test"

    )

    console.log(

        "[PASS] Unique event protection and append-only database model operations"

    )

    console.log(

        "\nAll 3 essential audit log model tests passed."

    )
}

// ==================== CLEANUP ====================

runTests()

    .catch(error => {

        console.error("[FAIL]", error.message)

        process.exitCode = 1

    })

    .finally(async () => {

        try {

            if (

                validatedDatabase &&

                mongoose.connection.readyState === 1

            ) {

                // Test-only cleanup through the native collection.
                // Remove only the uniquely identified test event.

                const result = await AuditLog.collection.deleteMany({

                    eventId: testEventId,

                    action: "system.audit_model_test",

                    source: "script"

                })

                console.log(

                    `Temporary audit fixtures removed: ${result.deletedCount}`

                )
            }

        } catch (error) {

            console.error(

                "Audit fixture cleanup failed:",

                error.message

            )

            process.exitCode = 1

        } finally {

            await mongoose.disconnect()
        }
    })
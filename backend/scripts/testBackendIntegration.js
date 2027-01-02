const assert = require("node:assert/strict")
const crypto = require("node:crypto")
const fs = require("node:fs")
const path = require("node:path")
const http = require("node:http")
const net = require("node:net")
const { spawn } = require("node:child_process")

const mongoose = require("mongoose")
const { io } = require("socket.io-client")


// ==================== CONFIGURATION ====================

const backendDir = path.resolve(__dirname, "..")

const databaseName =
    "FleetOS_e2e_" +
    crypto.randomUUID().replace(/-/g, "")

const databaseURI =
    `mongodb://127.0.0.1:27017/${databaseName}` +
    "?replicaSet=rs0&directConnection=true"

const password =
    "E2e!A7" + crypto.randomBytes(18).toString("hex")

const sockets = []

let child = null
let childStopped = true
let databaseOwned = false
let mockServer = null
let baseURL
let serverOutput = ""


// ==================== UTILITIES ====================

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms))

const dateAfterMinutes = minutes =>
    new Date(Date.now() + minutes * 60000).toISOString()

const dateAfterDays = days =>
    new Date(Date.now() + days * 86400000)
        .toISOString().slice(0, 10)

const waitUntil = async (condition, timeout = 15000) => {

    const deadline = Date.now() + timeout

    while (Date.now() < deadline) {

        const result = await condition()

        if (result) return result

        await sleep(200)
    }

    throw new Error("Timed out waiting for expected result")
}

const getFreePort = async () => {

    const server = net.createServer()

    await new Promise((resolve, reject) => {
        server.once("error", reject)
        server.listen(0, "127.0.0.1", resolve)
    })

    const port = server.address().port

    await new Promise(resolve => server.close(resolve))

    return port
}


// ==================== MOCK OSRM ====================

const startMockOSRM = async () => {

    mockServer = http.createServer((req, res) => {

        try {

            const url = new URL(
                req.url,
                "http://localhost"
            )

            const segments = url.pathname.split("/")

            const coordinates = decodeURIComponent(
                segments.at(-1)
            ).split(";").map(point =>
                point.split(",").map(Number)
            )

            if (
                coordinates.length < 2 ||
                coordinates.some(point =>
                    point.length !== 2 ||
                    point.some(n => !Number.isFinite(n))
                )
            ) {
                throw new Error("Invalid coordinates")
            }

            const distance = (a, b) =>
                Math.round(
                    Math.hypot(
                        a[0] - b[0],
                        a[1] - b[1]
                    ) * 120000
                )

            const waypoint = location => ({
                location,
                name: "Test waypoint",
                distance: 0
            })

            const waypoints =
                coordinates.map(waypoint)

            let result

            if (url.pathname.startsWith("/table/")) {

                const distances = coordinates.map(a =>
                    coordinates.map(b => distance(a, b))
                )

                result = {
                    code: "Ok",
                    distances,
                    durations: distances.map(row =>
                        row.map(value => value / 12)
                    ),
                    sources: waypoints,
                    destinations: waypoints
                }

            } else if (
                url.pathname.startsWith("/route/")
            ) {

                const legs = coordinates
                    .slice(1)
                    .map((point, index) => {

                        const meters = distance(
                            coordinates[index],
                            point
                        )

                        return {
                            distance: meters,
                            duration: meters / 12
                        }
                    })

                result = {
                    code: "Ok",
                    waypoints,
                    routes: [{
                        distance: legs.reduce(
                            (sum, leg) => sum + leg.distance,
                            0
                        ),
                        duration: legs.reduce(
                            (sum, leg) => sum + leg.duration,
                            0
                        ),
                        geometry: {
                            type: "LineString",
                            coordinates
                        },
                        legs
                    }]
                }

            } else {

                res.writeHead(404)
                return res.end()
            }

            res.writeHead(200, {
                "Content-Type": "application/json"
            })

            res.end(JSON.stringify(result))

        } catch {

            res.writeHead(400, {
                "Content-Type": "application/json"
            })

            res.end(JSON.stringify({
                code: "InvalidQuery"
            }))
        }
    })

    await new Promise((resolve, reject) => {

        mockServer.once("error", reject)

        mockServer.listen(
            0,
            "127.0.0.1",
            resolve
        )
    })

    return `http://127.0.0.1:${mockServer.address().port}`
}


// ==================== DATABASE SETUP ====================

const prepareDatabase = async () => {

    await mongoose.connect(databaseURI, {
        serverSelectionTimeoutMS: 10000
    })

    const hello = await mongoose.connection.db
        .admin().command({ hello: 1 })

    assert.equal(hello.setName, "rs0")
    assert.equal(hello.isWritablePrimary, true)

    assert.equal(
        mongoose.connection.db.databaseName,
        databaseName
    )

    const existing = await mongoose.connection.db
        .admin().listDatabases()

    assert.equal(
        existing.databases.some(
            db => db.name === databaseName
        ),
        false,
        "Temporary database already exists"
    )

    databaseOwned = true

    const modelsDir = path.join(
        backendDir,
        "models"
    )

    for (const file of fs.readdirSync(modelsDir)) {

        if (/Model\.js$/i.test(file)) {

            require(path.join(modelsDir, file))
        }
    }

    // Initialize collections and indexes before transactions.

    for (const model of Object.values(mongoose.models)) {

        await model.init()
    }

    console.log(
        "Temporary database ready:",
        databaseName
    )
}


// ==================== START TEST SERVER ====================

const startBackend = async osrmURL => {

    const port = await getFreePort()

    baseURL = `http://127.0.0.1:${port}`

    childStopped = false

    child = spawn(
        process.execPath,
        ["server.js"],
        {
            cwd: backendDir,

            env: {
                ...process.env,

                NODE_ENV: "test",

                PORT: String(port),

                CONNECTION_STRING: databaseURI,

                ACCESS_TOKEN_SECRET:
                    crypto.randomBytes(48).toString("hex"),

                REFRESH_TOKEN_SECRET:
                    crypto.randomBytes(48).toString("hex"),

                CLIENT_ORIGIN:
                    "http://localhost:5173",

                OSRM_BASE_URL: osrmURL,

                OSRM_PROFILE: "driving",

                OSRM_TIMEOUT_MS: "10000",

                OSRM_MAX_WAYPOINTS: "25",

                GPS_LIVE_THRESHOLD_SECONDS: "30",

                GPS_STALE_THRESHOLD_SECONDS: "120",

                ALERT_MONITOR_ENABLED: "false",

                OPERATIONAL_ALERTS_START_AT:
                    dateAfterMinutes(-1),

                SHUTDOWN_TIMEOUT_MS: "30000"
            },

            stdio: ["ignore", "pipe", "pipe"],

            windowsHide: true
        }
    )

    const collectOutput = chunk => {

        serverOutput = (
            serverOutput + chunk.toString()
        ).slice(-12000)
    }

    child.stdout.on("data", collectOutput)
    child.stderr.on("data", collectOutput)

    child.once("exit", () => {
        childStopped = true
    })

    child.once("error", error => {

        childStopped = true

        collectOutput(error.message)
    })

    await waitUntil(async () => {

        if (childStopped) {

            throw new Error(
                "Test backend stopped during startup"
            )
        }

        try {

            const response = await fetch(
                `${baseURL}/health/ready`,
                {
                    signal: AbortSignal.timeout(1000)
                }
            )

            const data = await response.json()

            return response.ok &&
                data.status === "ready"

        } catch {

            return false
        }

    }, 45000)

    console.log("Test backend ready:", baseURL)
}


// ==================== HTTP HELPER ====================

const request = async (
    method,
    endpoint,
    {
        token,
        cookie,
        body,
        status = 200
    } = {}
) => {

    const headers = {}

    if (token) {

        headers.Authorization = `Bearer ${token}`
    }

    if (cookie) {

        headers.Cookie = cookie
    }

    if (body !== undefined) {

        headers["Content-Type"] = "application/json"
    }

    const response = await fetch(
        baseURL + endpoint,
        {
            method,
            headers,

            body: body === undefined
                ? undefined
                : JSON.stringify(body),

            signal: AbortSignal.timeout(15000)
        }
    )

    const contentType =
        response.headers.get("content-type") || ""

    const data = contentType.includes("application/json")
        ? await response.json()
        : await response.text()

    assert.equal(
        response.status,
        status,
        `${method} ${endpoint}: ` +
        `${response.status} - ${data?.message || ""}`
    )

    return {
        data,
        headers: response.headers
    }
}

const getRefreshCookie = headers => {

    const cookie = headers.getSetCookie()
        .map(value => value.split(";")[0])
        .filter(value =>
            value.startsWith("refreshToken=") &&
            value !== "refreshToken="
        ).at(-1)

    assert.ok(cookie, "Refresh cookie is missing")

    return cookie
}


// ==================== TEST FIXTURES ====================

const registerCompany = async (letter, number) => {

    const email =
        `admin-${letter}@fleetos-e2e.example`

    const { data } = await request(
        "POST",
        "/api/auth/register-company",
        {
            status: 201,

            body: {
                companyName: `FleetOS Test Company ${letter}`,
                companyEmail:
                    `company-${letter}@fleetos-e2e.example`,
                companyPhone: `90000000${number}1`,
                address: "Test Warehouse",
                city: "Aluva",
                state: "Kerala",
                adminName: `Test Admin ${letter}`,
                adminEmail: email,
                adminPhone: `90000000${number}2`,
                password
            }
        }
    )

    return {
        companyId: data.company._id,
        userId: data.admin.id,
        email
    }
}

const login = async email => {

    const { data, headers } = await request(
        "POST",
        "/api/auth/login",
        {
            body: {
                email,
                password
            }
        }
    )

    return {
        token: data.accessToken,
        user: data.user,
        cookie: getRefreshCookie(headers)
    }
}

const createUser = async (
    token,
    role,
    email,
    phone
) => {

    const { data } = await request(
        "POST",
        "/api/users",
        {
            token,
            status: 201,

            body: {
                name: `Test ${role}`,
                email,
                password,
                phone,
                role
            }
        }
    )

    return data.user._id
}

const connectSocket = async token => {

    const socket = io(baseURL, {
        auth: { token },
        autoConnect: false,
        forceNew: true,
        reconnection: false,
        timeout: 5000
    })

    sockets.push(socket)

    await new Promise((resolve, reject) => {

        const timer = setTimeout(
            () => reject(
                new Error("Socket authentication timed out")
            ),
            8000
        )

        socket.once("socket:ready", () => {

            clearTimeout(timer)
            resolve()
        })

        socket.once("connect_error", error => {

            clearTimeout(timer)
            reject(error)
        })

        socket.connect()
    })

    return socket
}


// ==================== INTEGRATION TESTS ====================

const runTests = async () => {

    // ---------- TEST 1: AUTHENTICATION ----------

    console.log("\n[1/4] Authentication and tenant security")

    const companyA = await registerCompany("a", 1)
    const companyB = await registerCompany("b", 2)

    const adminA = await login(companyA.email)
    const adminB = await login(companyB.email)

    const me = await request(
        "GET",
        "/api/auth/me",
        { token: adminA.token }
    )

    assert.equal(me.data.user._id, companyA.userId)

    await request(
        "GET",
        "/api/companies",
        {
            token: adminA.token,
            status: 403
        }
    )

    const rotated = await request(
        "POST",
        "/api/auth/refresh",
        { cookie: adminA.cookie }
    )

    const newCookie =
        getRefreshCookie(rotated.headers)

    assert.notEqual(newCookie, adminA.cookie)

    await request(
        "POST",
        "/api/auth/refresh",
        {
            cookie: adminA.cookie,
            status: 401
        }
    )

    adminA.token = rotated.data.accessToken
    adminA.cookie = newCookie

    const token = adminA.token

    console.log("[PASS] Authentication and tenant security")


    // ---------- TEST 2: DISPATCH ----------

    console.log("\n[2/4] Driver, vehicle and trip creation")

    const driverEmail =
        "driver-a@fleetos-e2e.example"

    const customerEmail =
        "customer-a@fleetos-e2e.example"

    const driverUserId = await createUser(
        token,
        "driver",
        driverEmail,
        "9000000031"
    )

    const customerId = await createUser(
        token,
        "customer",
        customerEmail,
        "9000000032"
    )

    const driverAccount = await login(driverEmail)
    const customerAccount = await login(customerEmail)

    const driverResponse = await request(
        "POST",
        "/api/drivers",
        {
            token,
            status: 201,

            body: {
                userId: driverUserId,
                licenseNumber: "E2E-KL-0001",
                licenseExpiry: dateAfterDays(365),
                licenseCategories: ["LMV", "HMV"],
                joiningDate: dateAfterDays(-1)
            }
        }
    )

    const driverId =
        driverResponse.data.driver._id

    await request(
        "PATCH",
        `/api/drivers/${driverId}/availability`,
        {
            token,

            body: {
                availabilityStatus: "available"
            }
        }
    )

    const vehicleResponse = await request(
        "POST",
        "/api/vehicles",
        {
            token,
            status: 201,

            body: {
                registrationNumber: "KL41AB1234",
                vehicleType: "mini_truck",
                manufacturer: "Tata",
                model: "Ace Gold",
                manufacturingYear:
                    new Date().getFullYear() - 1,
                fuelType: "diesel",
                loadCapacityKg: 800,
                odometerKm: 1000
            }
        }
    )

    const vehicleId =
        vehicleResponse.data.vehicle._id

    const documents = {}

    for (const name of [
        "registrationCertificate",
        "insurance",
        "fitnessCertificate",
        "permit",
        "pollutionCertificate"
    ]) {

        documents[name] = {
            documentNumber: `E2E-${name}`,
            expiryDate: dateAfterDays(365)
        }
    }

    await request(
        "PATCH",
        `/api/vehicles/${vehicleId}/documents`,
        {
            token,
            body: documents
        }
    )

    await request(
        "PATCH",
        `/api/vehicles/${vehicleId}/availability`,
        {
            token,

            body: {
                availabilityStatus: "available"
            }
        }
    )

    const deliveryResponse = await request(
        "POST",
        "/api/deliveries",
        {
            token,
            status: 201,

            body: {
                customerId,

                pickupAddress: {
                    contactName: "Test Sender",
                    contactPhone: "9000000041",
                    addressLine: "Test Warehouse",
                    city: "Aluva",
                    state: "Kerala",
                    postalCode: "683101",
                    country: "India",

                    location: {
                        type: "Point",
                        coordinates: [76.35, 10.10]
                    }
                },

                deliveryAddress: {
                    contactName: "Test Receiver",
                    contactPhone: "9000000042",
                    addressLine: "Test Delivery Location",
                    city: "Ernakulam",
                    state: "Kerala",
                    postalCode: "682011",
                    country: "India",

                    location: {
                        type: "Point",
                        coordinates: [76.28, 9.98]
                    }
                },

                packageDetails: {
                    description: "Integration shipment",
                    weightKg: 100,
                    quantity: 2,
                    isFragile: false
                },

                scheduledPickupAt:
                    dateAfterMinutes(10),

                expectedDeliveryAt:
                    dateAfterMinutes(120),

                priority: "normal"
            }
        }
    )

    const deliveryId =
        deliveryResponse.data.delivery._id

    const tripBody = {

        driverId,
        vehicleId,

        deliveryIds: [deliveryId],

        scheduledStartAt:
            dateAfterMinutes(5),

        expectedEndAt:
            dateAfterMinutes(90),

        notes: "Phase 15 integration test"
    }

    await request(
        "POST",
        "/api/trips/validate-dispatch",
        {
            token,
            body: tripBody
        }
    )

    const tripResponse = await request(
        "POST",
        "/api/trips",
        {
            token,
            status: 201,
            body: tripBody
        }
    )

    const tripId = tripResponse.data.trip._id

    assert.equal(
        tripResponse.data.trip.status,
        "assigned"
    )

    await request(
        "GET",
        `/api/trips/${tripId}`,
        {
            token: adminB.token,
            status: 404
        }
    )

    await request(
        "POST",
        "/api/trips",
        {
            token,
            status: 409,
            body: tripBody
        }
    )

    await request(
        "PATCH",
        `/api/drivers/${driverId}/availability`,
        {
            token,
            status: 409,

            body: {
                availabilityStatus: "available"
            }
        }
    )

    console.log("[PASS] Dispatch and resource reservations")


    // ---------- TEST 3: ROUTING AND GPS ----------

    console.log("\n[3/4] Routing, GPS and socket security")

    await request(
        "POST",
        `/api/routes/trips/${tripId}/generate`,
        {
            token,
            status: 201,

            body: {
                startLocation: {
                    latitude: 10.09,
                    longitude: 76.34
                },

                endLocation: {
                    latitude: 9.97,
                    longitude: 76.27
                },

                objective: "duration"
            }
        }
    )

    const route = await mongoose.connection.db
        .collection("triproutes")
        .findOne({
            tripId: new mongoose.Types.ObjectId(tripId),
            isCurrent: true
        })

    assert.ok(route)
    assert.equal(route.version, 1)

    await request(
        "PATCH",
        `/api/trips/${tripId}/start`,
        {
            token: driverAccount.token,

            body: {
                startOdometerKm: 1000,
                remarks: "Integration test start"
            }
        }
    )

    await request(
        "PATCH",
        `/api/trips/${tripId}/deliveries/${deliveryId}/pickup`,
        {
            token: driverAccount.token,

            body: {
                remarks: "Shipment picked up"
            }
        }
    )

    const socketA = await connectSocket(token)

    const socketB = await connectSocket(
        adminB.token
    )

    const customerSocket = await connectSocket(
        customerAccount.token
    )

    const companyEvents = []
    const foreignEvents = []
    const customerEvents = []

    socketA.on(
        "gps:location",
        data => companyEvents.push(data)
    )

    socketB.on(
        "gps:location",
        data => foreignEvents.push(data)
    )

    customerSocket.on(
        "gps:delivery-location",
        data => customerEvents.push(data)
    )

    const gpsBody = {
        latitude: 10.10,
        longitude: 76.35,
        accuracyMeters: 5,
        speedKmph: 10,
        heading: 90,
        recordedAt: new Date().toISOString()
    }

    await request(
        "POST",
        "/api/gps/location",
        {
            token,
            status: 403,
            body: gpsBody
        }
    )

    const gps = await request(
        "POST",
        "/api/gps/location",
        {
            token: driverAccount.token,
            status: 201,
            body: gpsBody
        }
    )

    const gpsId = gps.data.gpsLocation._id

    assert.ok(gpsId)

    await waitUntil(() =>
        companyEvents.some(
            event => event.gpsLocationId === gpsId
        )
    )

    await waitUntil(() =>
        customerEvents.some(
            event => event.gpsLocationId === gpsId
        )
    )

    const duplicate = await request(
        "POST",
        "/api/gps/location",
        {
            token: driverAccount.token,
            body: gpsBody
        }
    )

    assert.equal(duplicate.data.duplicate, true)

    assert.equal(
        duplicate.data.gpsLocation._id,
        gpsId
    )

    const customerLocation = await request(
        "GET",
        `/api/gps/me/deliveries/${deliveryId}/latest`,
        {
            token: customerAccount.token
        }
    )

    assert.equal(
        customerLocation.data.hasLocation,
        true
    )

    await request(
        "GET",
        `/api/gps/vehicles/${vehicleId}/latest`,
        {
            token: adminB.token,
            status: 404
        }
    )

    await sleep(1000)

    assert.equal(foreignEvents.length, 0)

    assert.equal(
        companyEvents.filter(
            event => event.gpsLocationId === gpsId
        ).length,
        1
    )

    console.log("[PASS] Routing, GPS and socket security")


    // ---------- TEST 4: COMPLETION AND REPORTING ----------

    console.log("\n[4/4] Completion, analytics and audit logs")

    await request(
        "PATCH",
        `/api/trips/${tripId}/deliveries/${deliveryId}/arrive`,
        {
            token: driverAccount.token,

            body: {
                remarks: "Destination reached"
            }
        }
    )

    await request(
        "PATCH",
        `/api/trips/${tripId}/deliveries/${deliveryId}/complete`,
        {
            token: driverAccount.token,

            body: {
                remarks: "Shipment delivered"
            }
        }
    )

    await request(
        "PATCH",
        `/api/trips/${tripId}/complete`,
        {
            token: driverAccount.token,

            body: {
                endOdometerKm: 1012,
                remarks: "Integration trip completed"
            }
        }
    )

    const completed = await request(
        "GET",
        `/api/trips/${tripId}`,
        { token }
    )

    assert.equal(
        completed.data.trip.status,
        "completed"
    )

    assert.equal(
        completed.data.trip.isActive,
        false
    )

    const driver = await request(
        "GET",
        `/api/drivers/${driverId}`,
        { token }
    )

    const vehicle = await request(
        "GET",
        `/api/vehicles/${vehicleId}`,
        { token }
    )

    const delivery = await request(
        "GET",
        `/api/deliveries/${deliveryId}`,
        { token }
    )

    assert.equal(
        driver.data.driver.availabilityStatus,
        "available"
    )

    assert.equal(
        vehicle.data.vehicle.availabilityStatus,
        "available"
    )

    assert.equal(
        vehicle.data.vehicle.odometerKm,
        1012
    )

    assert.equal(
        delivery.data.delivery.status,
        "delivered"
    )

    await request(
        "GET",
        "/api/analytics/overview",
        { token }
    )

    await request(
        "GET",
        "/api/analytics/deliveries",
        { token }
    )

    await request(
        "GET",
        "/api/analytics/overview",
        {
            token: driverAccount.token,
            status: 403
        }
    )

    await request(
        "GET",
        "/api/notifications/unread-count",
        {
            token: driverAccount.token
        }
    )

    await waitUntil(async () => {

        const { data } = await request(
            "GET",
            "/api/audit-logs",
            { token }
        )

        return data.auditLogs?.length > 0
    })

    await request(
        "GET",
        "/api/audit-logs",
        {
            token: driverAccount.token,
            status: 403
        }
    )

    await request(
        "POST",
        "/api/auth/logout",
        {
            cookie: adminA.cookie
        }
    )

    await request(
        "POST",
        "/api/auth/refresh",
        {
            cookie: adminA.cookie,
            status: 401
        }
    )

    console.log("[PASS] Completion, analytics and audit logs")
}


// ==================== SAFE CLEANUP ====================

const cleanup = async () => {

    for (const socket of sockets) {

        socket.disconnect()
    }

    if (child && !childStopped) {

        child.kill("SIGTERM")

        try {

            await waitUntil(
                () => childStopped,
                35000
            )

        } catch {

            child.kill("SIGKILL")

            await waitUntil(
                () => childStopped,
                5000
            )
        }
    }

    if (mockServer) {

        mockServer.closeAllConnections()

        await new Promise(resolve =>
            mockServer.close(resolve)
        )
    }

    if (
        databaseOwned &&
        childStopped &&
        mongoose.connection.readyState === 1 &&
        mongoose.connection.db.databaseName === databaseName &&
        databaseName.startsWith("FleetOS_e2e_")
    ) {

        await mongoose.connection.db.dropDatabase()

        console.log(
            "\nTemporary test database removed successfully"
        )
    }

    await mongoose.disconnect()
}


// ==================== MAIN ====================

const main = async () => {

    console.log("\nFleetOS Phase 15.8 Integration Tests\n")

    try {

        await prepareDatabase()

        const osrmURL = await startMockOSRM()

        await startBackend(osrmURL)

        await runTests()

        console.log(
            "\nAll four integration test groups passed."
        )

    } catch (error) {

        console.error("\n[FAIL]", error.message)

        if (serverOutput) {

            console.error(
                "\nTest server output:\n",
                serverOutput
            )
        }

        process.exitCode = 1

    } finally {

        await cleanup()
    }
}

main().catch(error => {

    console.error(error.message)

    process.exitCode = 1
})
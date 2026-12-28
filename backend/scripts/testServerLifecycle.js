require("dotenv").config()

const assert = require("node:assert/strict")
const http = require("node:http")

const { Server } = require("socket.io")

const {
    io: createClient
} = require("socket.io-client")

const {
    getShutdownTimeout,
    closeNetwork,
    createServerLifecycle
} = require("../utils/serverLifecycle")

const {
    createReadinessCheck
} = require("../utils/healthCheckUtils")


// ==================== CONFIGURATION ====================

const BASE_URL =
    `http://localhost:${process.env.PORT || 5000}`

let passed = 0

const silentLogger = {

    log: () => {},

    error: () => {}
}


// ==================== HELPERS ====================

const pass = message => {

    passed++

    console.log(`[PASS] ${message}`)
}


const deferred = () => {

    let resolve

    const promise = new Promise(done => {

        resolve = done
    })

    return {

        promise,

        resolve
    }
}


const withDeadline = async (
    promise,
    timeoutMs = 5000
) => {

    let timer

    try {

        return await Promise.race([

            promise,

            new Promise((resolve, reject) => {

                timer = setTimeout(() => {

                    reject(
                        new Error("Test deadline exceeded")
                    )

                }, timeoutMs)
            })
        ])

    } finally {

        clearTimeout(timer)
    }
}


// ==================== TEST 1 ====================
// Live health endpoints

const testLiveHealth = async () => {

    const live = await fetch(

        `${BASE_URL}/health/live`,

        {

            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(live.status, 200)

    assert.deepEqual(

        await live.json(),

        {

            success: true,

            status: "alive"
        }
    )

    assert.equal(

        live.headers.get("cache-control"),

        "no-store"
    )

    const ready = await fetch(

        `${BASE_URL}/health/ready`,

        {

            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(ready.status, 200)

    assert.deepEqual(

        await ready.json(),

        {

            success: true,

            status: "ready"
        }
    )

    assert.equal(

        ready.headers.get("cache-control"),

        "no-store"
    )

    const root = await fetch(

        BASE_URL,

        {

            signal: AbortSignal.timeout(5000)
        }
    )

    assert.equal(root.status, 200)

    assert.equal(

        (await root.json()).message,

        "FleetOS API is running"
    )

    pass(
        "Liveness, readiness and existing health API"
    )
}


// ==================== TEST 2 ====================
// Readiness failures

const testReadiness = async () => {

    let serverReady = true

    let databaseConnected = true

    let shouldFail = false

    const check = createReadinessCheck({

        isServerReady: () => serverReady,

        isDatabaseConnected: () => databaseConnected,

        pingDatabase: async () => {

            if (shouldFail) {

                throw new Error("Simulated database failure")
            }
        }
    })

    assert.equal(await check(), true)

    shouldFail = true

    assert.equal(await check(), false)

    shouldFail = false

    databaseConnected = false

    assert.equal(await check(), false)

    databaseConnected = true

    serverReady = false

    assert.equal(await check(), false)

    // Simulate a slow database response.

    const slowPing = deferred()

    let calls = 0

    const slowCheck = createReadinessCheck({

        isServerReady: () => true,

        isDatabaseConnected: () => true,

        pingDatabase: () => {

            calls++

            return slowPing.promise
        },

        timeoutMs: 50
    })

    const results = await Promise.all([

        slowCheck(),

        slowCheck()
    ])

    assert.deepEqual(
        results,
        [false, false]
    )

    assert.equal(

        calls,

        1,

        "Concurrent probes must share one ping"
    )

    slowPing.resolve()

    pass(
        "Database failure, readiness timeout and concurrent probe protection"
    )
}


// ==================== TEST 3 ====================
// Real HTTP and WebSocket shutdown

const testNetworkShutdown = async () => {

    const requestStarted = deferred()

    const releaseRequest = deferred()

    const cleanupOrder = []

    let responseFinished = false

    let socket

    const server = http.createServer(

        (req, res) => {

            requestStarted.resolve()

            res.once("finish", () => {

                responseFinished = true
            })

            releaseRequest.promise.then(() => {

                res.statusCode = 200

                res.end("Request completed")
            })
        }
    )

    const io = new Server(server)

    try {

        await new Promise((resolve, reject) => {

            server.once("error", reject)

            server.listen(

                0,

                "127.0.0.1",

                resolve
            )
        })

        const url =
            `http://127.0.0.1:${server.address().port}`

        socket = createClient(url, {

            transports: ["websocket"],

            autoConnect: false,

            reconnection: false,

            timeout: 3000
        })

        const connected = new Promise(
            (resolve, reject) => {

                socket.once("connect", resolve)

                socket.once("connect_error", reject)

                socket.connect()
            }
        )

        await withDeadline(connected)

        assert.equal(socket.connected, true)

        const disconnected = new Promise(resolve => {

            socket.once("disconnect", resolve)
        })

        const pendingRequest = fetch(

            `${url}/slow`,

            {

                signal: AbortSignal.timeout(10000)
            }

        ).then(async response => {

            assert.equal(response.status, 200)

            return await response.text()
        })

        pendingRequest.catch(() => {})

        await withDeadline(
            requestStarted.promise
        )

        // Configure the shutdown lifecycle.

        const lifecycle = createServerLifecycle({

            closeNetwork: async () => {

                await closeNetwork(
                    server,
                    io
                )

                cleanupOrder.push("network")
            },

            stopWorkers: async () => {

                cleanupOrder.push("workers")
            },

            drainAuditWrites: async () => {

                assert.ok(responseFinished)

                assert.ok(
                    cleanupOrder.includes("network")
                )

                assert.ok(
                    cleanupOrder.includes("workers")
                )

                cleanupOrder.push("audit")
            },

            disconnectDatabase: async () => {

                assert.equal(

                    cleanupOrder.at(-1),

                    "audit"
                )

                cleanupOrder.push("database")
            },

            timeoutMs: 5000,

            logger: silentLogger
        })

        assert.equal(

            lifecycle.markReady(),

            true
        )

        assert.equal(

            lifecycle.isReady(),

            true
        )

        const shutdown =
            lifecycle.shutdown("TEST")

        assert.equal(

            lifecycle.getState(),

            "draining"
        )

        assert.equal(

            lifecycle.isReady(),

            false
        )

        // Repeated calls reuse the same shutdown.

        assert.strictEqual(

            lifecycle.shutdown("SECOND_SIGNAL"),

            shutdown
        )

        // Socket must disconnect while the existing
        // HTTP request is still being processed.

        await withDeadline(disconnected)

        assert.equal(socket.connected, false)

        assert.equal(responseFinished, false)

        // Allow the ongoing HTTP request to finish.

        releaseRequest.resolve()

        assert.equal(

            await pendingRequest,

            "Request completed"
        )

        const result = await shutdown

        assert.ok(result.ok)

        assert.equal(result.timedOut, false)

        assert.equal(

            lifecycle.getState(),

            "stopped"
        )

        assert.equal(server.listening, false)

        assert.deepEqual(

            cleanupOrder.slice(-2),

            ["audit", "database"]
        )

    } finally {

        releaseRequest.resolve()

        socket?.disconnect()

        await withDeadline(

            closeNetwork(server, io)
        )
    }

    pass(
        "HTTP request draining, WebSocket closure and audit-before-database shutdown"
    )
}


// ==================== TEST 4 ====================
// Deadline and cleanup failure handling

const testShutdownSafety = async () => {

    assert.equal(

        getShutdownTimeout({}),

        30000
    )

    assert.throws(() =>

        getShutdownTimeout({

            SHUTDOWN_TIMEOUT_MS: "100"
        })
    )

    const actions = []

    const failedWorker = createServerLifecycle({

        closeNetwork: async () => {

            actions.push("network")
        },

        stopWorkers: async () => {

            throw new Error("Simulated worker failure")
        },

        drainAuditWrites: async () => {

            actions.push("audit")
        },

        disconnectDatabase: async () => {

            actions.push("database")
        },

        timeoutMs: 1000,

        logger: silentLogger
    })

    const failure =
        await failedWorker.shutdown("TEST_FAILURE")

    assert.equal(failure.ok, false)

    assert.equal(failure.timedOut, false)

    assert.ok(

        failure.errors.includes(
            "Background workers"
        )
    )

    assert.deepEqual(

        actions.slice(-2),

        ["audit", "database"]
    )

    // Verify shutdown during startup.

    const startup = deferred()

    const startupLifecycle = createServerLifecycle({

        waitForStartup: () => startup.promise,

        closeNetwork: async () => {},

        stopWorkers: async () => {},

        drainAuditWrites: async () => {},

        disconnectDatabase: async () => {},

        timeoutMs: 1000,

        logger: silentLogger
    })

    const startupShutdown =
        startupLifecycle.shutdown("STARTUP_TEST")

    assert.equal(

        startupLifecycle.markReady(),

        false
    )

    startup.resolve()

    assert.ok(
        (await startupShutdown).ok
    )

    // Simulate an operation that never completes.

    const blocked = deferred()

    const timeoutLifecycle = createServerLifecycle({

        closeNetwork: () => blocked.promise,

        stopWorkers: async () => {},

        drainAuditWrites: async () => {},

        disconnectDatabase: async () => {},

        timeoutMs: 50,

        logger: silentLogger
    })

    const timeout =
        await timeoutLifecycle.shutdown("TIMEOUT_TEST")

    assert.equal(timeout.ok, false)

    assert.equal(timeout.timedOut, true)

    assert.equal(

        timeoutLifecycle.getState(),

        "timed_out"
    )

    blocked.resolve()

    pass(
        "Shutdown timeout, startup protection and cleanup failure handling"
    )
}


// ==================== RUN ALL TESTS ====================

const runTests = async () => {

    try {

        await testLiveHealth()

        await testReadiness()

        await testNetworkShutdown()

        await testShutdownSafety()

        console.log(

            `\nAll ${passed} Phase 14.9 essential tests passed`
        )

    } catch (error) {

        console.error(

            "\n[FAIL]",

            error.message
        )

        console.log(

            `${passed}/4 essential tests passed`
        )

        process.exitCode = 1
    }
}

runTests()
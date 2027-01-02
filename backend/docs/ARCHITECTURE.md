# FleetOS Backend Architecture

## Overview

FleetOS is a multi-tenant fleet and logistics management
platform designed to manage companies, employees, drivers,
vehicles, delivery orders, trips and real-time tracking.

## Architecture Pattern

The backend follows a layered modular monolith architecture.

Request flow:

Client
  -> Express API
  -> Security middleware
  -> Routes
  -> Controllers
  -> Services
  -> Mongoose models
  -> MongoDB

Socket.IO provides authenticated real-time communication.

OSRM provides road routing, distance and duration calculations.

## Technology Stack

- Node.js 24
- Express.js 5
- MongoDB replica set
- Mongoose
- Socket.IO
- JSON Web Tokens
- bcrypt
- Helmet
- Express Rate Limit
- OSRM

## Roles

- Super Admin
- Company Admin
- Dispatcher
- Driver
- Customer

## Modules

1. Authentication
2. Role-based access control
3. Company management
4. Employee management
5. Driver management
6. Vehicle management
7. Delivery management
8. Trip and dispatch management
9. GPS and real-time tracking
10. Routing and ETA calculation
11. Notifications and alerts
12. Analytics and reporting
13. Audit logging
14. Security and production readiness

## API Inventory

The Phase 14 checkpoint contains 95 REST business operations
and 3 health endpoints.

## Security

- Access and refresh token authentication
- Refresh token rotation and hashed storage
- Current account and company verification
- Role-based authorization
- Tenant isolation
- Resource ownership checks
- Rate limiting
- Request protection
- Sensitive JSON response protection
- Audit log generation and retrieval
- Restricted audit history access

## Database

MongoDB uses a replica set to support transactions and
notification change streams.

Transactions protect multi-resource operations including
trip dispatch, resource reservations and lifecycle changes.

## Background Workers

- Notification change stream watcher
- Operational alert worker
- Automated alert monitoring worker

## Health Endpoints

GET /
GET /health/live
GET /health/ready

## Server Lifecycle

The server supports graceful shutdown, worker cleanup,
pending audit write draining and MongoDB disconnection.

## Deployment Considerations

The current backend is designed for a single application
instance.

Before horizontal scaling, review shared rate limiting,
distributed Socket.IO adapters and background worker
coordination.

Production infrastructure requires HTTPS, protected
environment variables, a persistent MongoDB replica set,
database backups and an appropriate routing service.

Existing records created before timestamp support was
corrected may not contain historical creation timestamps.
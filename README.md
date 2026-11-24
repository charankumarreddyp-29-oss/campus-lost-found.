# Campus Lost & Found Portal

Full-stack web app for Sai University's Web Technology project. Report lost or found items, search and filter listings, submit claims, and review them.

**Stack:** HTML5/CSS3/ES6 modules (no framework) · Node.js + Express · MongoDB (Mongoose) · JWT auth · Postman · Git/GitHub

## Run locally
1. Install Node 18+ and MongoDB (or create a free MongoDB Atlas cluster).
2. `npm install`
3. Copy `.env.example` to `.env` and set `MONGODB_URI` and a long random `JWT_SECRET`.
4. `npm run seed` (creates 12 sample items, 3 users, 1 claim)
5. `npm start`, then open http://localhost:3000

Seed logins (password `Password@123`): `admin@sai.edu` (admin), `ananya@sai.edu`, `rahul@sai.edu`.

## Features
Home with recent items · register/login/logout (bcrypt + JWT) · report lost/found with optional image · keyword, category, location and type filters · claim submit/approve/reject · user dashboard · admin dashboard with statistics.

**Custom feature:** duplicate-item alert while reporting (suggests open items of the opposite type with similar names and the same category) plus date sorting on browse. Confirm this with your instructor.

## API summary
| Method | Endpoint | Access |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | public |
| GET | /api/auth/me | user |
| GET | /api/items (q, category, location, type, sort) | public |
| GET | /api/items/duplicates, /api/items/:id | public |
| GET | /api/items/mine | user |
| POST | /api/items (multipart, image optional) | user |
| PUT / DELETE | /api/items/:id | owner or admin |
| POST | /api/claims | user |
| GET | /api/claims/mine, /api/claims/received | user |
| PATCH | /api/claims/:id | item owner or admin |
| GET | /api/admin/stats, /api/admin/claims | admin |

## Postman
Import `postman/lost-found.postman_collection.json`, run `npm run seed`, then run the collection in order (14 requests with test scripts). Export the run results as your testing evidence.

## Deploy (Render + MongoDB Atlas)
Push to GitHub, create a Web Service on Render (build `npm install`, start `npm start`), add `MONGODB_URI` and `JWT_SECRET` as environment variables, then run `npm run seed` once from your machine pointed at the Atlas URI. Uploaded images on free hosts are not permanent; mention this in your report.

## AI-use disclosure
Add a short note here and in your report describing what AI assisted with. Read and understand every file before your viva.

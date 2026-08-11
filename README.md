DIZO Photos — Static demo website

Files:
- index.html
- styles.css
- scripts.js

Quick preview (from project folder):

```bash
python -m http.server 8000
# then open http://localhost:8000
```

Notes:
- The portfolio upload preview is client-side only (no files are sent to a server).
- The booking form is handled client-side as a demo. To receive real bookings, you need a backend endpoint or a form service (Formspree, Netlify Forms, or Google Forms).
- To accept payments, integrate a payment provider and avoid placing raw payment instructions in public HTML. The phone number used in this demo is: 0777848951

Backend (Node/Express)
----------------------
This project includes a simple Node/Express backend demo that accepts uploads and booking requests and saves bookings to `data/bookings.json` and file uploads to the `uploads/` folder.

Quick start:

```bash
# from project folder (c:/Users/HP/Desktop/dizo)
npm install
node server.js
# or for development with nodemon:
npm run dev
```

Endpoints:
- `POST /api/uploads` — multipart/form-data `files` field; saves files to `uploads/` and returns `files` with URLs.
- `POST /api/bookings` — JSON body `{ name, email, date, message }`; appends to `data/bookings.json` and returns the saved booking.

Admin endpoints/UI (JWT)
- `GET /admin` — admin UI (`admin.html`).
- `POST /api/admin/login` — login, returns `{ token, refreshToken }`.
- `POST /api/admin/refresh` — send `{ refreshToken }` to obtain a new access token.
- `POST /api/admin/logout` — revoke a refresh token (authenticated).
- `GET /api/admin/bookings` — list bookings (admin only, supports `q`, `page`, `per`).
- `DELETE /api/admin/bookings/:id` — delete booking by id (admin only).
- `POST /api/admin/bookings/batch-delete` — delete multiple bookings `{ ids: [...] }`.
- `GET /api/admin/uploads` — list uploaded files (admin only).
- `DELETE /api/admin/uploads/:publicId` — delete an uploaded file by Cloudinary public_id (admin only).
- `POST /api/admin/uploads/batch-delete` — delete multiple uploads `{ ids: [public_id,...] }`.

Default admin credentials (for local demo):
- user: `admin`
- pass: `password`

Set real credentials in a `.env` file:

```
ADMIN_USER=youruser
ADMIN_PASS=yourpass
```

Cloudinary credentials (for uploads):
Set these in `.env` (create a free Cloudinary account to get values):

```
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

JWT secret:

```
JWT_SECRET=some_long_secret
```

Security & Production notes:
- This is a minimal demo. For production, validate and sanitize inputs, add authentication, rate-limiting, and use a proper database or object storage (S3) for uploads.
- Do not commit `uploads/` or `data/` to public repos. Use storage solutions for durability.

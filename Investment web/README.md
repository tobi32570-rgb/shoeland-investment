# Shoeland Investment App - Complete File Structure

## Core Application Files

### Backend
**server.js** (495 lines)
- Express.js REST API server
- SQLite database integration
- User authentication (phone-based)
- Bank transfer deposits via Paystack
- Withdrawal request management
- Admin approval workflows
- Telegram alert system
- 6 investment plan configuration
- Email creation from phone for Paystack

### Frontend - Pages
**login.html** (52 lines)
- Phone + password authentication
- Link to registration
- Error messaging

**register.html** (60 lines)
- Full name, phone, password fields
- Password strength requirement
- Auto-redirect to dashboard on success

**dashboard.html** (180 lines)
- Investment plan display (6 plans)
- Bank detail form storage
- Paystack payment initiation
- Deposit history table
- Withdrawal request form
- Transaction history (deposits + withdrawals)
- Telegram support contact

**admin.html** (145 lines)
- Platform summary dashboard
- Pending deposits table with Paystack payment links
- Pending withdrawals table with approval buttons
- All users list with investment totals
- Real-time statistics

### Styling
**style.css** (220 lines)
- Responsive design (mobile-first)
- Form styling
- Table styling
- Plan card grid layout
- Color scheme (Tailwind-inspired)
- Dark topbar, light cards
- Media queries for mobile

## Configuration Files

**.env.example** (11 lines)
- Template for environment variables
- Paystack API key placeholders
- Session secret placeholder
- Telegram config options
- Port configuration

**.env** (Created during setup)
- Actual environment variables (SECRET - don't commit)
- Session secret
- Paystack keys (test or live)
- Telegram bot config
- Base URL for production

**package.json** (25 lines)
- Node.js dependencies
- Start script (`npm start`)
- Project metadata

## Database

**schema.sql** (43 lines)
- `users` table (id, name, phone, password, role, bank_*)
- `deposits` table (id, user_id, plan_*, amount, daily_earn, status, reference, created_at, approved_at)
- `withdrawals` table (id, user_id, amount, fee, net_amount, bank_*, status, requested_at, processed_at)

**investment.db** (auto-generated)
- SQLite3 database file
- Created on first server start
- Stores all user, deposit, withdrawal data

## Documentation

**QUICKSTART.md** (120 lines)
- What's included
- Next steps to launch
- Project file structure
- Deployment overview
- Money flow explanation
- Admin features summary
- Security checklist
- Support contact

**DEPLOYMENT.md** (180 lines)
- Complete deployment guide
- Local setup instructions
- DigitalOcean App Platform deployment
- DigitalOcean Droplet + PM2 setup
- Nginx reverse proxy configuration
- SSL/HTTPS setup
- Paystack integration guide
- Telegram alerts setup
- Feature table (6 investment plans)
- Troubleshooting section

**README.md** (This file)
- File structure overview
- Feature summary
- Setup instructions

---

## How Everything Connects

```
User Browser
    ↓
login.html / register.html / dashboard.html / admin.html (Frontend)
    ↓
HTTP Requests to /api/*
    ↓
server.js (Express Backend)
    ↓
SQLite Database (investment.db)
    ↓
External Services:
  - Paystack API (for deposits)
  - Telegram API (for alerts)
```

---

## Feature Implementation

### Authentication (Phone-Based)
- `POST /api/register` - Create account with name, phone, password
- `POST /api/login` - Authenticate with phone + password
- `POST /api/logout` - Destroy session

### User Profile
- `GET /api/user` - Get current user info
- `POST /api/bank-details` - Store bank account for withdrawals

### Investment Plans
- `GET /api/plans` - List 6 available plans
- Plans hardcoded in `PLANS` array in server.js

### Deposits (Paystack)
- `POST /api/deposit/initiate` - Start Paystack payment
- `POST /api/deposit/verify` - Confirm payment success
- `GET /api/deposits` - User deposit history
- `GET /api/admin/deposits` - Admin sees all pending deposits

### Withdrawals
- `POST /api/withdraw` - Request withdrawal (15% fee calculated)
- `GET /api/withdrawals` - User withdrawal history
- `GET /api/admin/withdrawals` - Admin sees pending withdrawals
- `POST /api/admin/withdrawals/:id/approve` - Admin approves payment

### Admin
- `GET /api/admin/summary` - Platform statistics
- `GET /api/admin/users` - All users with totals
- `GET /api/admin/deposits` - All deposits
- `GET /api/admin/withdrawals` - All withdrawals

---

## Data Flow Examples

### User Registration
1. Fill form: name, phone, password
2. POST to `/api/register`
3. Password hashed with bcrypt
4. Saved to `users` table
5. Session created
6. Redirect to dashboard

### User Deposits ₦5,000
1. Browse 6 plans on dashboard
2. Click "Deposit" on ₦5,000 plan
3. POST to `/api/deposit/initiate`
4. Server creates record in `deposits` table
5. Server calls Paystack API → gets payment link
6. User clicks link → Paystack hosted page
7. User enters bank details, completes payment
8. Paystack redirects back to app
9. POST to `/api/deposit/verify`
10. Server marks deposit as "approved"
11. Telegram alert sent to admin

### Admin Approves Withdrawal
1. Admin sees pending withdrawal request
2. Reviews user bank details
3. Clicks "Approve" button
4. POST to `/api/admin/withdrawals/:id/approve`
5. Server marks withdrawal as "processed"
6. Telegram alert sent: transfer complete

---

## Environment Variables Required

| Variable | Example | Purpose |
|----------|---------|---------|
| SESSION_SECRET | abc123xyz789 | Session encryption |
| BASE_URL | https://shoeland.com | Paystack callback URL |
| PAYSTACK_SECRET_KEY | sk_live_xxx | Paystack API authorization |
| PAYSTACK_PUBLIC_KEY | pk_live_xxx | Client-side key (optional) |
| ADMIN_TELEGRAM_NUMBER | 08102661405 | Display on UI |
| TELEGRAM_BOT_TOKEN | 1234:ABCDxyz | Optional alerts |
| TELEGRAM_CHAT_ID | 987654321 | Optional alerts |
| PORT | 3000 | Server port |

---

## Deployment Options

1. **Local**: `npm install && npm start`
2. **DigitalOcean App Platform**: Auto-deploys from GitHub
3. **DigitalOcean Droplet**: Manual setup with PM2 + Nginx
4. **Other**: Heroku, Render, Railway (all compatible)

See `DEPLOYMENT.md` for detailed instructions.

---

## Total Files: 12

- 4 HTML pages (login, register, dashboard, admin)
- 1 CSS file (styling)
- 1 JavaScript backend (server.js)
- 1 SQL schema (schema.sql)
- 1 package config (package.json)
- 2 env files (.env.example, .env)
- 2 documentation files (DEPLOYMENT.md, QUICKSTART.md)
- 1 database file (investment.db - auto-generated)

---

## Next Actions

1. **Fill in .env** with Paystack keys
2. **Test locally** with `npm start`
3. **Deploy to DigitalOcean** using DEPLOYMENT.md
4. **Get Paystack live keys** and update .env
5. **Announce to users** via Telegram

---

**Everything is ready to launch!** 🚀

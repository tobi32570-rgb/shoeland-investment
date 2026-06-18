require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const bcrypt = require('bcrypt');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const { request } = require('undici');

const app = express();
const dbPath = path.join(__dirname, 'investment.db');
const db = new sqlite3.Database(dbPath);

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const ADMIN_TELEGRAM_NUMBER = process.env.ADMIN_TELEGRAM_NUMBER || '08102661405';
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || '';

// Opay bank details for deposits
const BANK_DETAILS = {
  bank: 'Opay',
  accountNumber: '8082566830',
  accountName: 'Borode tobiloba'
};

const PLANS = [
  { id: '3000', label: 'Starter', amount: 3000, dailyEarn: 1000 },
  { id: '5000', label: 'Silver', amount: 5000, dailyEarn: 1700 },
  { id: '10000', label: 'Gold', amount: 10000, dailyEarn: 3500 },
  { id: '30000', label: 'Platinum', amount: 30000, dailyEarn: 10000 },
  { id: '50000', label: 'Diamond', amount: 50000, dailyEarn: 15000 },
  { id: '80000', label: 'Elite', amount: 80000, dailyEarn: 25000 }
];

const formatNGN = (value) => `₦${Number(value).toFixed(2)}`;
const getPlan = (planId) => PLANS.find((plan) => plan.id === String(planId));

const sendTelegramAlert = async (message) => {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    console.log('Telegram alert skipped:', message);
    return;
  }

  try {
    await request(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: message, parse_mode: 'HTML' })
    });
  } catch (error) {
    console.error('Telegram alert error:', error);
  }
};

app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'shoeland-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 4 }
}));
app.use(express.static(__dirname));

const initDb = () => {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      balance REAL NOT NULL DEFAULT 1000,
      first_deposit_made INTEGER NOT NULL DEFAULT 0,
      bank_name TEXT,
      bank_account TEXT,
      bank_account_name TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);

    db.all(`PRAGMA table_info(users)`, (infoErr, columns) => {
      if (infoErr) return console.error('Schema check failed:', infoErr);
      const names = columns.map((col) => col.name);
      if (!names.includes('balance')) {
        db.run('ALTER TABLE users ADD COLUMN balance REAL NOT NULL DEFAULT 1000');
      }
      if (!names.includes('first_deposit_made')) {
        db.run('ALTER TABLE users ADD COLUMN first_deposit_made INTEGER NOT NULL DEFAULT 0');
      }
    });

    db.run(`CREATE TABLE IF NOT EXISTS deposits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      plan_id TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      amount REAL NOT NULL,
      daily_earn REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reference TEXT,
      created_at TEXT NOT NULL,
      approved_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS withdrawals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      fee REAL NOT NULL,
      net_amount REAL NOT NULL,
      bank_name TEXT NOT NULL,
      bank_account TEXT NOT NULL,
      bank_account_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at TEXT NOT NULL,
      processed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )`);

    const adminPhone = '08102661405';
    const adminPassword = 'Admin@123';

    db.get('SELECT id FROM users WHERE phone = ?', [adminPhone], (err, row) => {
      if (err) return console.error('Database error:', err);
      if (!row) {
        bcrypt.hash(adminPassword, 10, (hashErr, hash) => {
          if (hashErr) return console.error(hashErr);
          db.run(
            'INSERT INTO users (name, phone, password, role) VALUES (?, ?, ?, ?)',
            ['Timeless', adminPhone, hash, 'admin'],
            (insertErr) => {
              if (insertErr) return console.error(insertErr);
              console.log('Admin user created: Timeless / 08102661405 / Admin@123');
            }
          );
        });
      }
    });
  });
};

const requireLogin = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
};

const requireAdmin = (req, res, next) => {
  if (req.session.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
};

app.get('/api/user', requireLogin, (req, res) => {
  db.get('SELECT id, name, phone, role, balance, first_deposit_made, bank_name, bank_account, bank_account_name FROM users WHERE id = ?', [req.session.userId], (err, row) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    res.json(row || {});
  });
});

app.post('/api/register', (req, res) => {
  const { name, phone, password } = req.body;
  if (!name || !phone || !password) {
    return res.status(400).json({ error: 'Name, phone and password are required' });
  }

  const cleanedPhone = String(phone).replace(/\D/g, '');
  if (cleanedPhone.length < 10) {
    return res.status(400).json({ error: 'Valid phone number is required' });
  }

  db.get('SELECT id FROM users WHERE phone = ?', [cleanedPhone], (err, row) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (row) return res.status(400).json({ error: 'Phone number is already registered' });

    bcrypt.hash(password, 10, (hashErr, hash) => {
      if (hashErr) return res.status(500).json({ error: 'Hashing failed' });

      db.run(
        'INSERT INTO users (name, phone, password) VALUES (?, ?, ?)',
        [name, cleanedPhone, hash],
        function (insertErr) {
          if (insertErr) return res.status(500).json({ error: 'Could not register user' });

          req.session.userId = this.lastID;
          req.session.role = 'user';
          res.json({ success: true });
        }
      );
    });
  });
});

app.post('/api/login', (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) {
    return res.status(400).json({ error: 'Phone and password are required' });
  }

  const cleanedPhone = String(phone).replace(/\D/g, '');
  db.get('SELECT id, name, phone, password, role FROM users WHERE phone = ?', [cleanedPhone], (err, user) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!user) return res.status(400).json({ error: 'Invalid credentials' });

    bcrypt.compare(password, user.password, (compareErr, match) => {
      if (compareErr) return res.status(500).json({ error: 'Authentication failed' });
      if (!match) return res.status(400).json({ error: 'Invalid credentials' });

      req.session.userId = user.id;
      req.session.role = user.role;
      res.json({ success: true, role: user.role });
    });
  });
});

app.post('/api/logout', requireLogin, (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

app.post('/api/bank-details', requireLogin, (req, res) => {
  const { bank_name, bank_account, bank_account_name } = req.body;
  if (!bank_name || !bank_account || !bank_account_name) {
    return res.status(400).json({ error: 'Bank name, account number, and account name are required' });
  }

  db.run(
    'UPDATE users SET bank_name = ?, bank_account = ?, bank_account_name = ? WHERE id = ?',
    [bank_name, bank_account, bank_account_name, req.session.userId],
    (err) => {
      if (err) return res.status(500).json({ error: 'Failed to update bank details' });
      res.json({ success: true });
    }
  );
});

app.get('/api/plans', (req, res) => {
  res.json(PLANS.map((plan) => ({ id: plan.id, label: plan.label, amount: plan.amount, dailyEarn: plan.dailyEarn })));
});

app.get('/api/bank-deposit-details', (req, res) => {
  res.json(BANK_DETAILS);
});

app.post('/api/deposit/request', requireLogin, (req, res) => {
  const { plan_id, reference } = req.body;
  const plan = getPlan(plan_id);
  if (!plan) {
    return res.status(400).json({ error: 'Invalid deposit plan selected' });
  }
  if (!reference || reference.trim().length === 0) {
    return res.status(400).json({ error: 'Transaction reference is required' });
  }

  db.run(
    'INSERT INTO deposits (user_id, plan_id, plan_name, amount, daily_earn, status, reference, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime("now"))',
    [req.session.userId, plan.id, plan.label, plan.amount, plan.dailyEarn, 'pending', reference.trim()],
    function (err) {
      if (err) return res.status(500).json({ error: 'Failed to submit deposit request' });

      db.get('SELECT name, phone FROM users WHERE id = ?', [req.session.userId], (userErr, user) => {
        if (!userErr && user) {
          const message = `New deposit request:\nUser: ${user.name}\nPhone: ${user.phone}\nPlan: ${plan.label}\nAmount: ${formatNGN(plan.amount)}\nReference: ${reference.trim()}\nContact: ${ADMIN_TELEGRAM_NUMBER}`;
          sendTelegramAlert(message);
        }
      });

      res.json({ success: true, depositId: this.lastID });
    }
  );
});

app.get('/api/deposits', requireLogin, (req, res) => {
  db.all(
    'SELECT id, plan_id, plan_name, amount, daily_earn, status, reference, created_at, approved_at FROM deposits WHERE user_id = ? ORDER BY created_at DESC',
    [req.session.userId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.post('/api/withdraw', requireLogin, (req, res) => {
  const { amount, bank_name, bank_account, bank_account_name } = req.body;
  const value = parseFloat(amount);
  if (!amount || Number.isNaN(value) || value < 1000) {
    return res.status(400).json({ error: 'Minimum withdrawal amount is 1000 NGN' });
  }
  if (!bank_name || !bank_account || !bank_account_name) {
    return res.status(400).json({ error: 'Bank details are required for withdrawal' });
  }

  db.get('SELECT balance, first_deposit_made, name, phone FROM users WHERE id = ?', [req.session.userId], (userErr, user) => {
    if (userErr) return res.status(500).json({ error: 'Database error' });
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (!user.first_deposit_made) {
      return res.status(400).json({ error: 'You must complete your first deposit before withdrawals are enabled' });
    }
    if (value > user.balance) {
      return res.status(400).json({ error: 'Insufficient balance for this withdrawal' });
    }

    const fee = Number((value * 0.15).toFixed(2));
    const netAmount = Number((value - fee).toFixed(2));

    db.run('UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?', [value, req.session.userId, value], function (balanceErr) {
      if (balanceErr) return res.status(500).json({ error: 'Failed to reserve withdrawal funds' });
      if (this.changes === 0) return res.status(400).json({ error: 'Insufficient balance for withdrawal' });

      db.run(
        'INSERT INTO withdrawals (user_id, amount, fee, net_amount, bank_name, bank_account, bank_account_name, status, requested_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime("now"))',
        [req.session.userId, value, fee, netAmount, bank_name, bank_account, bank_account_name, 'pending'],
        function (insertErr) {
          if (insertErr) return res.status(500).json({ error: 'Failed to submit withdrawal request' });

          const message = `New withdrawal request:\nUser: ${user.name}\nPhone: ${user.phone}\nAmount: ${formatNGN(value)}\nFee: ${formatNGN(fee)}\nNet: ${formatNGN(netAmount)}\nBank: ${bank_name}\nAccount: ${bank_account}\nContact: ${ADMIN_TELEGRAM_NUMBER}`;
          sendTelegramAlert(message);
          res.json({ success: true, withdrawalId: this.lastID, fee, netAmount });
        }
      );
    });
  });
});

app.get('/api/withdrawals', requireLogin, (req, res) => {
  db.all(
    'SELECT id, amount, fee, net_amount, bank_name, bank_account, bank_account_name, status, requested_at, processed_at FROM withdrawals WHERE user_id = ? ORDER BY requested_at DESC',
    [req.session.userId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.get('/api/admin/summary', requireLogin, requireAdmin, (req, res) => {
  db.get('SELECT COUNT(*) AS users FROM users', [], (err, userRow) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    db.get('SELECT COUNT(*) AS deposits, COALESCE(SUM(amount), 0) AS total_deposits FROM deposits WHERE status = ?', ['approved'], (err2, depositRow) => {
      if (err2) return res.status(500).json({ error: 'Database error' });
      db.get('SELECT COUNT(*) AS withdrawals, COALESCE(SUM(amount), 0) AS total_withdrawals, COALESCE(SUM(fee), 0) AS total_fees FROM withdrawals WHERE status = ?', ['processed'], (err3, withdrawRow) => {
        if (err3) return res.status(500).json({ error: 'Database error' });
        res.json({
          users: userRow.users,
          approvedDeposits: depositRow.deposits,
          totalDeposited: depositRow.total_deposits,
          processedWithdrawals: withdrawRow.withdrawals,
          totalWithdrawn: withdrawRow.total_withdrawals,
          totalFees: withdrawRow.total_fees
        });
      });
    });
  });
});

app.get('/api/admin/users', requireLogin, requireAdmin, (req, res) => {
  db.all(
    `SELECT u.id, u.name, u.phone, u.role, u.bank_name, u.bank_account, u.bank_account_name,
      COALESCE(SUM(d.amount), 0) AS total_deposited,
      COALESCE(SUM(w.amount), 0) AS total_withdrawn,
      COUNT(d.id) AS deposit_count,
      COUNT(w.id) AS withdrawal_count
      FROM users u
      LEFT JOIN deposits d ON u.id = d.user_id AND d.status = 'approved'
      LEFT JOIN withdrawals w ON u.id = w.user_id AND w.status = 'processed'
      GROUP BY u.id
      ORDER BY total_deposited DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.get('/api/admin/deposits', requireLogin, requireAdmin, (req, res) => {
  db.all(
    'SELECT d.id, u.name AS user_name, u.phone AS user_phone, d.plan_name, d.amount, d.daily_earn, d.status, d.reference, d.created_at, d.approved_at FROM deposits d JOIN users u ON d.user_id = u.id ORDER BY d.created_at DESC',
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.get('/api/admin/withdrawals', requireLogin, requireAdmin, (req, res) => {
  db.all(
    'SELECT w.id, u.name AS user_name, u.phone AS user_phone, w.amount, w.fee, w.net_amount, w.bank_name, w.bank_account, w.bank_account_name, w.status, w.requested_at, w.processed_at FROM withdrawals w JOIN users u ON w.user_id = u.id ORDER BY w.requested_at DESC',
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.post('/api/admin/deposits/:id/approve', requireLogin, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid deposit id' });

  db.run(
    'UPDATE deposits SET status = ?, approved_at = datetime("now") WHERE id = ? AND status = ?',
    ['approved', id, 'pending'],
    function (err) {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (this.changes === 0) return res.status(404).json({ error: 'Deposit not found or already approved' });

      db.get('SELECT user_id, amount FROM deposits WHERE id = ?', [id], (getErr, deposit) => {
        if (getErr || !deposit) {
          return res.json({ success: true });
        }

        db.run(
          'UPDATE users SET first_deposit_made = 1, balance = balance + ? WHERE id = ?',
          [deposit.amount, deposit.user_id],
          (userErr) => {
            if (userErr) console.error('Failed to update user balance after deposit approval:', userErr);
            return res.json({ success: true });
          }
        );
      });
    }
  );
});

app.post('/api/admin/withdrawals/:id/approve', requireLogin, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid withdrawal id' });

  db.run(
    'UPDATE withdrawals SET status = ?, processed_at = datetime("now") WHERE id = ? AND status = ?',
    ['processed', id, 'pending'],
    function (err) {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (this.changes === 0) return res.status(404).json({ error: 'Withdrawal not found or already processed' });
      res.json({ success: true });
    }
  );
});

app.get('/', (req, res) => {
  res.redirect('/login.html');
});

initDb();

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Shoeland investment app running at http://localhost:${port}`);
});


app.get('/api/deposits', requireLogin, (req, res) => {
  db.all(
    'SELECT id, plan_id, plan_name, amount, daily_earn, status, reference, authorization_url, created_at, approved_at FROM deposits WHERE user_id = ? ORDER BY created_at DESC',
    [req.session.userId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.get('/api/withdrawals', requireLogin, (req, res) => {
  db.all(
    'SELECT id, amount, fee, net_amount, bank_name, bank_account, bank_account_name, status, requested_at, processed_at FROM withdrawals WHERE user_id = ? ORDER BY requested_at DESC',
    [req.session.userId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

app.get('/', (req, res) => {
  res.redirect('/login.html');
});

initDb();

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Shoeland investment app running at l`)
});

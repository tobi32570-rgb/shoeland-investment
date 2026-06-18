import os
import sqlite3
import json
from datetime import datetime
from functools import wraps
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

from flask import Flask, request, jsonify, session, redirect
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__, static_folder='.', static_url_path='')
app.secret_key = os.getenv('SESSION_SECRET', 'shoeland-secret')
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax'
)

BASE_URL = os.getenv('BASE_URL', 'http://localhost:3000')
ADMIN_TELEGRAM_NUMBER = os.getenv('ADMIN_TELEGRAM_NUMBER', '08102661405')
TELEGRAM_BOT_TOKEN = os.getenv('TELEGRAM_BOT_TOKEN', '')
TELEGRAM_CHAT_ID = os.getenv('TELEGRAM_CHAT_ID', '')

BANK_DETAILS = {
    'bank': 'Opay',
    'accountNumber': '8082566830',
    'accountName': 'Borode tobiloba'
}

PLANS = [
    {'id': '3000', 'label': 'Starter', 'amount': 3000, 'dailyEarn': 1000},
    {'id': '5000', 'label': 'Silver', 'amount': 5000, 'dailyEarn': 1700},
    {'id': '10000', 'label': 'Gold', 'amount': 10000, 'dailyEarn': 3500},
    {'id': '30000', 'label': 'Platinum', 'amount': 30000, 'dailyEarn': 10000},
    {'id': '50000', 'label': 'Diamond', 'amount': 50000, 'dailyEarn': 15000},
    {'id': '80000', 'label': 'Elite', 'amount': 80000, 'dailyEarn': 25000}
]

DB_PATH = os.path.join(os.path.dirname(__file__), 'investment.db')


def get_db():
    if 'db' not in app.__dict__:
        conn = sqlite3.connect(DB_PATH, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        app.db = conn
    return app.db


def format_ngn(value):
    try:
        return f"₦{float(value):.2f}"
    except (TypeError, ValueError):
        return '₦0.00'


def send_telegram_alert(message: str):
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        print('Telegram alert skipped:', message)
        return

    payload = json.dumps({
        'chat_id': TELEGRAM_CHAT_ID,
        'text': message,
        'parse_mode': 'HTML'
    }).encode('utf-8')

    req = Request(
        f'https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage',
        data=payload,
        headers={'Content-Type': 'application/json'}
    )
    try:
        with urlopen(req, timeout=10) as resp:
            resp.read()
    except (URLError, HTTPError) as err:
        print('Telegram alert error:', err)


def init_db():
    db = get_db()
    cursor = db.cursor()

    cursor.execute(
        '''CREATE TABLE IF NOT EXISTS users (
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
        )'''
    )

    cursor.execute(
        '''CREATE TABLE IF NOT EXISTS deposits (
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
        )'''
    )

    cursor.execute(
        '''CREATE TABLE IF NOT EXISTS withdrawals (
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
        )'''
    )

    db.commit()

    cursor.execute('PRAGMA table_info(users)')
    existing_columns = [row['name'] for row in cursor.fetchall()]
    if 'balance' not in existing_columns:
        cursor.execute('ALTER TABLE users ADD COLUMN balance REAL NOT NULL DEFAULT 1000')
    if 'first_deposit_made' not in existing_columns:
        cursor.execute('ALTER TABLE users ADD COLUMN first_deposit_made INTEGER NOT NULL DEFAULT 0')
    db.commit()

    admin_phone = '08102661405'
    admin_password = 'Admin@123'
    cursor.execute('SELECT id FROM users WHERE phone = ?', (admin_phone,))
    if cursor.fetchone() is None:
        cursor.execute(
            'INSERT INTO users (name, phone, password, role) VALUES (?, ?, ?, ?)',
            ('Timeless', admin_phone, generate_password_hash(admin_password), 'admin')
        )
        db.commit()
        print('Admin user created: Timeless / 08102661405 / Admin@123')


init_db()


def get_plan(plan_id):
    return next((plan for plan in PLANS if str(plan['id']) == str(plan_id)), None)


def login_required(f):
    @wraps(f)
    def wrapped(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'Unauthorized'}), 401
        return f(*args, **kwargs)
    return wrapped


def admin_required(f):
    @wraps(f)
    def wrapped(*args, **kwargs):
        if session.get('role') != 'admin':
            return jsonify({'error': 'Forbidden'}), 403
        return f(*args, **kwargs)
    return wrapped


@app.route('/api/user')
@login_required
def api_user():
    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        'SELECT id, name, phone, role, balance, first_deposit_made, bank_name, bank_account, bank_account_name FROM users WHERE id = ?',
        (session['user_id'],)
    )
    row = cursor.fetchone()
    if not row:
        return jsonify({}), 404
    return jsonify(dict(row))


@app.route('/api/register', methods=['POST'])
def api_register():
    data = request.get_json(silent=True) or request.form
    name = data.get('name', '').strip()
    phone = data.get('phone', '').strip()
    password = data.get('password', '')

    if not name or not phone or not password:
        return jsonify({'error': 'Name, phone and password are required'}), 400

    cleaned_phone = ''.join(filter(str.isdigit, phone))
    if len(cleaned_phone) < 10:
        return jsonify({'error': 'Valid phone number is required'}), 400

    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT id FROM users WHERE phone = ?', (cleaned_phone,))
    if cursor.fetchone():
        return jsonify({'error': 'Phone number is already registered'}), 400

    cursor.execute(
        'INSERT INTO users (name, phone, password) VALUES (?, ?, ?)',
        (name, cleaned_phone, generate_password_hash(password))
    )
    db.commit()
    session['user_id'] = cursor.lastrowid
    session['role'] = 'user'
    return jsonify({'success': True})


@app.route('/api/login', methods=['POST'])
def api_login():
    data = request.get_json(silent=True) or request.form
    phone = data.get('phone', '').strip()
    password = data.get('password', '')

    if not phone or not password:
        return jsonify({'error': 'Phone and password are required'}), 400

    cleaned_phone = ''.join(filter(str.isdigit, phone))
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT id, password, role FROM users WHERE phone = ?', (cleaned_phone,))
    user = cursor.fetchone()
    if not user or not check_password_hash(user['password'], password):
        return jsonify({'error': 'Invalid credentials'}), 400

    session['user_id'] = user['id']
    session['role'] = user['role']
    return jsonify({'success': True, 'role': user['role']})


@app.route('/api/logout', methods=['POST'])
@login_required
def api_logout():
    session.clear()
    return jsonify({'success': True})


@app.route('/api/bank-details', methods=['POST'])
@login_required
def api_bank_details():
    data = request.get_json(silent=True) or request.form
    bank_name = data.get('bank_name', '').strip()
    bank_account = data.get('bank_account', '').strip()
    bank_account_name = data.get('bank_account_name', '').strip()

    if not bank_name or not bank_account or not bank_account_name:
        return jsonify({'error': 'Bank name, account number, and account name are required'}), 400

    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        'UPDATE users SET bank_name = ?, bank_account = ?, bank_account_name = ? WHERE id = ?',
        (bank_name, bank_account, bank_account_name, session['user_id'])
    )
    db.commit()
    return jsonify({'success': True})


@app.route('/api/plans')
def api_plans():
    return jsonify(PLANS)


@app.route('/api/bank-deposit-details')
def api_bank_deposit_details():
    return jsonify(BANK_DETAILS)


@app.route('/api/deposit/request', methods=['POST'])
@login_required
def api_deposit_request():
    data = request.get_json(silent=True) or request.form
    plan_id = data.get('plan_id')
    reference = data.get('reference', '').strip()

    plan = get_plan(plan_id)
    if not plan:
        return jsonify({'error': 'Invalid deposit plan selected'}), 400
    if not reference:
        return jsonify({'error': 'Transaction reference is required'}), 400

    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        'INSERT INTO deposits (user_id, plan_id, plan_name, amount, daily_earn, status, reference, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        (session['user_id'], plan['id'], plan['label'], plan['amount'], plan['dailyEarn'], 'pending', reference, datetime.utcnow().isoformat())
    )
    db.commit()

    cursor.execute('SELECT name, phone FROM users WHERE id = ?', (session['user_id'],))
    user = cursor.fetchone()
    if user:
        message = (
            f"New deposit request:\nUser: {user['name']}\n"
            f"Phone: {user['phone']}\n"
            f"Plan: {plan['label']}\n"
            f"Amount: {format_ngn(plan['amount'])}\n"
            f"Reference: {reference}\n"
            f"Contact: {ADMIN_TELEGRAM_NUMBER}"
        )
        send_telegram_alert(message)

    return jsonify({'success': True, 'depositId': cursor.lastrowid})


@app.route('/api/deposits')
@login_required
def api_deposits():
    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        'SELECT id, plan_id, plan_name, amount, daily_earn, status, reference, created_at, approved_at FROM deposits WHERE user_id = ? ORDER BY created_at DESC',
        (session['user_id'],)
    )
    rows = [dict(row) for row in cursor.fetchall()]
    return jsonify(rows)


@app.route('/api/withdraw', methods=['POST'])
@login_required
def api_withdraw():
    data = request.get_json(silent=True) or request.form
    amount = data.get('amount')
    bank_name = data.get('bank_name', '').strip()
    bank_account = data.get('bank_account', '').strip()
    bank_account_name = data.get('bank_account_name', '').strip()

    try:
        value = float(amount)
    except (TypeError, ValueError):
        return jsonify({'error': 'Invalid withdrawal amount'}), 400

    if value < 1000:
        return jsonify({'error': 'Minimum withdrawal amount is 1000 NGN'}), 400
    if not bank_name or not bank_account or not bank_account_name:
        return jsonify({'error': 'Bank details are required for withdrawal'}), 400

    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT balance, first_deposit_made, name, phone FROM users WHERE id = ?', (session['user_id'],))
    user = cursor.fetchone()
    if not user:
        return jsonify({'error': 'User not found'}), 400
    if not user['first_deposit_made']:
        return jsonify({'error': 'You must complete your first deposit before withdrawals are enabled'}), 400
    if value > user['balance']:
        return jsonify({'error': 'Insufficient balance for this withdrawal'}), 400

    fee = round(value * 0.15, 2)
    net_amount = round(value - fee, 2)

    cursor.execute('UPDATE users SET balance = balance - ? WHERE id = ?', (value, session['user_id']))
    cursor.execute(
        'INSERT INTO withdrawals (user_id, amount, fee, net_amount, bank_name, bank_account, bank_account_name, status, requested_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        (session['user_id'], value, fee, net_amount, bank_name, bank_account, bank_account_name, 'pending', datetime.utcnow().isoformat())
    )
    db.commit()

    message = (
        f"New withdrawal request:\nUser: {user['name']}\n"
        f"Phone: {user['phone']}\n"
        f"Amount: {format_ngn(value)}\n"
        f"Fee: {format_ngn(fee)}\n"
        f"Net: {format_ngn(net_amount)}\n"
        f"Bank: {bank_name}\n"
        f"Account: {bank_account}\n"
        f"Contact: {ADMIN_TELEGRAM_NUMBER}"
    )
    send_telegram_alert(message)

    return jsonify({'success': True, 'withdrawalId': cursor.lastrowid, 'fee': fee, 'netAmount': net_amount})


@app.route('/api/withdrawals')
@login_required
def api_withdrawals():
    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        'SELECT id, amount, fee, net_amount, bank_name, bank_account, bank_account_name, status, requested_at, processed_at FROM withdrawals WHERE user_id = ? ORDER BY requested_at DESC',
        (session['user_id'],)
    )
    rows = [dict(row) for row in cursor.fetchall()]
    return jsonify(rows)


@app.route('/api/admin/summary')
@login_required
@admin_required
def api_admin_summary():
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT COUNT(*) AS users FROM users')
    users = cursor.fetchone()['users']

    cursor.execute('SELECT COUNT(*) AS deposits, COALESCE(SUM(amount), 0) AS total_deposits FROM deposits WHERE status = ?', ('approved',))
    deposit_row = cursor.fetchone()

    cursor.execute('SELECT COUNT(*) AS withdrawals, COALESCE(SUM(amount), 0) AS total_withdrawals, COALESCE(SUM(fee), 0) AS total_fees FROM withdrawals WHERE status = ?', ('processed',))
    withdrawal_row = cursor.fetchone()

    return jsonify({
        'users': users,
        'approvedDeposits': deposit_row['deposits'],
        'totalDeposited': deposit_row['total_deposits'],
        'processedWithdrawals': withdrawal_row['withdrawals'],
        'totalWithdrawn': withdrawal_row['total_withdrawals'],
        'totalFees': withdrawal_row['total_fees']
    })


@app.route('/api/admin/users')
@login_required
@admin_required
def api_admin_users():
    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        '''SELECT u.id, u.name, u.phone, u.role, u.bank_name, u.bank_account, u.bank_account_name,
            COALESCE(SUM(d.amount), 0) AS total_deposited,
            COALESCE(SUM(w.amount), 0) AS total_withdrawn,
            COUNT(d.id) AS deposit_count,
            COUNT(w.id) AS withdrawal_count
            FROM users u
            LEFT JOIN deposits d ON u.id = d.user_id AND d.status = 'approved'
            LEFT JOIN withdrawals w ON u.id = w.user_id AND w.status = 'processed'
            GROUP BY u.id
            ORDER BY total_deposited DESC'''
    )
    rows = [dict(row) for row in cursor.fetchall()]
    return jsonify(rows)


@app.route('/api/admin/deposits')
@login_required
@admin_required
def api_admin_deposits():
    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        '''SELECT d.id, u.name AS user_name, u.phone AS user_phone, d.plan_name, d.amount, d.daily_earn, d.status, d.reference, d.created_at, d.approved_at
           FROM deposits d
           JOIN users u ON d.user_id = u.id
           ORDER BY d.created_at DESC'''
    )
    rows = [dict(row) for row in cursor.fetchall()]
    return jsonify(rows)


@app.route('/api/admin/withdrawals')
@login_required
@admin_required
def api_admin_withdrawals():
    db = get_db()
    cursor = db.cursor()
    cursor.execute(
        '''SELECT w.id, u.name AS user_name, u.phone AS user_phone, w.amount, w.fee, w.net_amount, w.bank_name, w.bank_account, w.bank_account_name, w.status, w.requested_at, w.processed_at
           FROM withdrawals w
           JOIN users u ON w.user_id = u.id
           ORDER BY w.requested_at DESC'''
    )
    rows = [dict(row) for row in cursor.fetchall()]
    return jsonify(rows)


@app.route('/api/admin/deposits/<int:deposit_id>/approve', methods=['POST'])
@login_required
@admin_required
def api_admin_approve_deposit(deposit_id):
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT user_id, amount FROM deposits WHERE id = ? AND status = ?', (deposit_id, 'pending'))
    deposit = cursor.fetchone()
    if not deposit:
        return jsonify({'error': 'Deposit not found or already approved'}), 404

    cursor.execute('UPDATE deposits SET status = ?, approved_at = ? WHERE id = ?', ('approved', datetime.utcnow().isoformat(), deposit_id))
    cursor.execute('UPDATE users SET first_deposit_made = 1, balance = balance + ? WHERE id = ?', (deposit['amount'], deposit['user_id']))
    db.commit()
    return jsonify({'success': True})


@app.route('/api/admin/withdrawals/<int:withdrawal_id>/approve', methods=['POST'])
@login_required
@admin_required
def api_admin_approve_withdrawal(withdrawal_id):
    db = get_db()
    cursor = db.cursor()
    cursor.execute('SELECT id FROM withdrawals WHERE id = ? AND status = ?', (withdrawal_id, 'pending'))
    if not cursor.fetchone():
        return jsonify({'error': 'Withdrawal not found or already processed'}), 404

    cursor.execute('UPDATE withdrawals SET status = ?, processed_at = ? WHERE id = ?', ('processed', datetime.utcnow().isoformat(), withdrawal_id))
    db.commit()
    return jsonify({'success': True})


@app.route('/')
def index():
    return redirect('/login.html')


@app.route('/<path:path>')
def serve_static(path):
    return app.send_static_file(path)


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', 3000)), debug=False)

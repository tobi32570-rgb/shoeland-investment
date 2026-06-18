const STORAGE = {
  users: 'invapp_users',
  current: 'invapp_current',
  deposits: 'invapp_deposits',
  withdrawals: 'invapp_withdrawals',
  notifications: 'invapp_notifications'
};

const PLANS = [
  { id: 'starter', label: 'Starter', amount: 3000, dailyEarn: 1000, durationDays: 5 },
  { id: 'silver', label: 'Silver', amount: 5000, dailyEarn: 1700, durationDays: 7 },
  { id: 'gold', label: 'Gold', amount: 10000, dailyEarn: 3500, durationDays: 10 },
  { id: 'platinum', label: 'Platinum', amount: 30000, dailyEarn: 10000, durationDays: 14 },
  { id: 'diamond', label: 'Diamond', amount: 50000, dailyEarn: 15000, durationDays: 18 },
  { id: 'elite', label: 'Elite', amount: 80000, dailyEarn: 25000, durationDays: 21 }
];

function getStorage(key, fallback) {
  return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
}

function setStorage(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function getCurrentUser() {
  const current = JSON.parse(sessionStorage.getItem(STORAGE.current) || 'null');
  if (!current) return null;
  const users = getStorage(STORAGE.users, []);
  return users.find((user) => user.id === current.id) || null;
}

function setCurrentUser(user) {
  sessionStorage.setItem(STORAGE.current, JSON.stringify({ id: user.id }));
}

function logout() {
  sessionStorage.removeItem(STORAGE.current);
  window.location.href = 'login.html';
}

function formatCurrency(value) {
  return `₦${Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function createReferralCode(name) {
  const letters = name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'INV';
  return `${letters}${Math.floor(1000 + Math.random() * 9000)}`;
}

function seedApp() {
  const existing = getStorage(STORAGE.users, []);
  if (!existing.length) {
    const admin = {
      id: generateId('user'),
      name: 'Shoeland Admin',
      phone: '08102661405',
      password: 'Admin@123',
      role: 'admin',
      balance: 100000,
      joinedAt: new Date().toISOString(),
      referralCode: 'ADMIN01',
      referredBy: null,
      referrals: []
    };
    const sample = {
      id: generateId('user'),
      name: 'Amina Yusuf',
      phone: '08123456789',
      password: 'Pass1234',
      role: 'user',
      balance: 8500,
      joinedAt: new Date().toISOString(),
      referralCode: createReferralCode('Amina'),
      referredBy: 'ADMIN01',
      referrals: []
    };
    setStorage(STORAGE.users, [admin, sample]);
    setStorage(STORAGE.deposits, [
      {
        id: generateId('dep'),
        userId: sample.id,
        planId: 'silver',
        planName: 'Silver',
        amount: 5000,
        dailyEarn: 1700,
        status: 'approved',
        reference: 'REF-20240612-01',
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
        approvedAt: new Date(Date.now() - 2 * 86400000).toISOString()
      }
    ]);
    setStorage(STORAGE.withdrawals, []);
    setStorage(STORAGE.notifications, [
      {
        id: generateId('note'),
        userId: sample.id,
        title: 'Welcome to Shoeland',
        message: 'Your account is set up and ready for your first investment.',
        createdAt: new Date().toISOString(),
        read: false
      }
    ]);
  }
}

function findUserByPhone(phone) {
  const users = getStorage(STORAGE.users, []);
  return users.find((user) => user.phone === phone);
}

function updateUser(user) {
  const users = getStorage(STORAGE.users, []);
  const index = users.findIndex((item) => item.id === user.id);
  if (index !== -1) {
    users[index] = user;
    setStorage(STORAGE.users, users);
  }
}

function addNotification(userId, title, message) {
  const notes = getStorage(STORAGE.notifications, []);
  notes.unshift({
    id: generateId('note'),
    userId,
    title,
    message,
    createdAt: new Date().toISOString(),
    read: false
  });
  setStorage(STORAGE.notifications, notes);
}

function showToast(message, variant = 'success') {
  const container = document.querySelector('.toast-container');
  if (!container) return;
  const toast = document.createElement('article');
  toast.className = `toast ${variant}`;
  toast.innerHTML = `<strong>${variant === 'danger' ? 'Oops!' : variant === 'warning' ? 'Heads up!' : 'Success!'}</strong><small>${message}</small>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 4200);
}

function initNavigation(active) {
  const nav = document.querySelectorAll('.nav-item');
  nav.forEach((link) => {
    if (link.dataset.page === active) link.classList.add('active');
  });
}

function requireAuth(redirect = 'login.html') {
  const user = getCurrentUser();
  if (!user) {
    window.location.href = redirect;
    return null;
  }
  return user;
}

function getUserDeposits(userId) {
  return getStorage(STORAGE.deposits, []).filter((deposit) => deposit.userId === userId);
}

function getUserWithdrawals(userId) {
  return getStorage(STORAGE.withdrawals, []).filter((withdrawal) => withdrawal.userId === userId);
}

function getUserNotifications(userId) {
  return getStorage(STORAGE.notifications, []).filter((note) => note.userId === userId);
}

function approveDeposit(depositId) {
  const deposits = getStorage(STORAGE.deposits, []);
  const deposit = deposits.find((item) => item.id === depositId);
  if (!deposit || deposit.status !== 'pending') return;
  deposit.status = 'approved';
  deposit.approvedAt = new Date().toISOString();
  setStorage(STORAGE.deposits, deposits);
  const users = getStorage(STORAGE.users, []);
  const user = users.find((item) => item.id === deposit.userId);
  if (user) {
    user.balance = Number(user.balance) + Number(deposit.amount);
    updateUser(user);
    addNotification(user.id, 'Deposit Approved', `Your ${deposit.planName} deposit has been approved.`);
  }
}

function approveWithdrawal(withdrawalId) {
  const withdrawals = getStorage(STORAGE.withdrawals, []);
  const withdrawal = withdrawals.find((item) => item.id === withdrawalId);
  if (!withdrawal || withdrawal.status !== 'pending') return;
  withdrawal.status = 'processed';
  withdrawal.processedAt = new Date().toISOString();
  setStorage(STORAGE.withdrawals, withdrawals);

  const users = getStorage(STORAGE.users, []);
  const withdrawalUser = users.find((item) => item.id === withdrawal.userId);
  if (withdrawalUser) {
    addNotification(withdrawalUser.id, 'Withdrawal Processed', `Your withdrawal of ${formatCurrency(withdrawal.amount)} has been processed.`);
  }
}

function initPage() {
  seedApp();
  const page = document.body.dataset.page;
  const active = document.body.dataset.page || '';
  initNavigation(active);

  switch (page) {
    case 'login':
      initLogin();
      break;
    case 'register':
      initRegister();
      break;
    case 'dashboard':
      initDashboard();
      break;
    case 'plans':
      initPlans();
      break;
    case 'deposit':
      initDeposit();
      break;
    case 'withdraw':
      initWithdraw();
      break;
    case 'referral':
      initReferral();
      break;
    case 'profile':
      initProfile();
      break;
    case 'transactions':
      initTransactions();
      break;
    case 'notifications':
      initNotifications();
      break;
    case 'settings':
      initSettings();
      break;
    case 'admin':
      initAdmin();
      break;
    default:
      break;
  }
}

function initLogin() {
  const form = document.getElementById('loginForm');
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const phone = form.phone.value.trim();
    const password = form.password.value;
    const user = findUserByPhone(phone);
    const error = document.getElementById('loginError');
    if (!user || user.password !== password) {
      if (error) error.textContent = 'Invalid phone or password';
      return;
    }
    setCurrentUser(user);
    showToast(`Welcome back, ${user.name}`);
    window.location.href = user.role === 'admin' ? 'admin.html' : 'dashboard.html';
  });
}

function initRegister() {
  const form = document.getElementById('registerForm');
  const inviteParam = new URLSearchParams(window.location.search).get('invite');
  if (inviteParam && form?.invite) {
    form.invite.value = inviteParam.toUpperCase();
  }
  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = form.name.value.trim();
    const phone = form.phone.value.trim();
    const password = form.password.value;
    const invite = form.invite.value.trim().toUpperCase();
    const error = document.getElementById('registerError');

    if (!name || !phone || !password) {
      if (error) error.textContent = 'All fields are required';
      return;
    }

    if (findUserByPhone(phone)) {
      if (error) error.textContent = 'Phone is already registered';
      return;
    }

    const users = getStorage(STORAGE.users, []);
    const newUser = {
      id: generateId('user'),
      name,
      phone,
      password,
      role: 'user',
      balance: 1000,
      joinedAt: new Date().toISOString(),
      referralCode: createReferralCode(name),
      referredBy: null,
      referrals: []
    };

    if (invite) {
      const referrer = getStorage(STORAGE.users, []).find((item) => item.referralCode === invite);
      if (referrer) {
        newUser.referredBy = referrer.id;
        referrer.referrals = referrer.referrals || [];
        referrer.referrals.push(newUser.id);
        updateUser(referrer);
      }
    }

    users.push(newUser);
    setStorage(STORAGE.users, users);
    addNotification(newUser.id, 'Welcome Aboard', 'Your Shoeland account has been created successfully. Start investing today.');
    setCurrentUser(newUser);
    showToast('Account created successfully');
    window.location.href = 'dashboard.html';
  });
}

function initDashboard() {
  const user = requireAuth();
  if (!user) return;
  const introTitle = document.getElementById('dashboardTitle');
  const summaryName = document.getElementById('dashboardName');
  const walletAmount = document.getElementById('walletAmount');
  const earningsAmount = document.getElementById('earningsAmount');
  const activePlans = document.getElementById('activePlans');
  const referralBonus = document.getElementById('referralBonus');
  const pendingStatus = document.getElementById('pendingStatus');
  const depositTotal = document.getElementById('depositTotal');
  const plansGrid = document.getElementById('dashboardPlans');

  if (summaryName) summaryName.textContent = user.name;
  if (walletAmount) walletAmount.textContent = formatCurrency(user.balance);

  const deposits = getUserDeposits(user.id);
  const withdrawals = getUserWithdrawals(user.id);
  const approvedDeposits = deposits.filter((item) => item.status === 'approved');
  const pendingDeposits = deposits.filter((item) => item.status === 'pending');
  const earned = approvedDeposits.reduce((total, item) => total + item.dailyEarn, 0);
  const totalDeposit = approvedDeposits.reduce((total, item) => total + item.amount, 0);
  const referralCount = getStorage(STORAGE.users, []).filter((item) => item.referredBy === user.id).length;
  const referralReward = referralCount * 1200;

  if (earningsAmount) earningsAmount.textContent = formatCurrency(earned);
  if (activePlans) activePlans.textContent = approvedDeposits.length;
  if (referralBonus) referralBonus.textContent = formatCurrency(referralReward);
  if (pendingStatus) pendingStatus.textContent = pendingDeposits.length;
  if (depositTotal) depositTotal.textContent = formatCurrency(totalDeposit);

  if (plansGrid) {
    plansGrid.innerHTML = PLANS.slice(0, 4)
      .map(
        (plan) => `
      <article class="action-card glow-card">
        <div>
          <p class="svg-badge">${plan.label}</p>
          <h3>${formatCurrency(plan.amount)}</h3>
          <p class="form-note">Earn ${formatCurrency(plan.dailyEarn)} daily over ${plan.durationDays} days.</p>
        </div>
        <a class="btn" href="deposit.html?plan=${plan.id}">Invest Now</a>
      </article>`
      )
      .join('');
  }

  const logoutButton = document.getElementById('logoutAction');
  logoutButton?.addEventListener('click', logout);
}

function initPlans() {
  const user = requireAuth();
  if (!user) return;
  const plansArea = document.getElementById('plansArea');
  if (plansArea) {
    plansArea.innerHTML = PLANS.map(
      (plan) => `
      <section class="card glow-card">
        <div class="card-header">
          <div>
            <p class="card-title">${plan.label}</p>
            <p class="card-subtitle">${plan.durationDays}-day plan</p>
          </div>
          <span class="svg-badge">${formatCurrency(plan.amount)}</span>
        </div>
        <p class="form-note">Daily return ${formatCurrency(plan.dailyEarn)} for ${plan.durationDays} days.</p>
        <div style="margin-top: 18px; display: flex; gap: 12px; flex-wrap: wrap;">
          <a class="btn" href="deposit.html?plan=${plan.id}">Choose</a>
        </div>
      </section>`
    ).join('');
  }
}

function initDeposit() {
  const user = requireAuth();
  if (!user) return;
  const planSelect = document.getElementById('depositPlan');
  const amountPreview = document.getElementById('depositAmount');
  const earnPreview = document.getElementById('depositEarnings');
  const depositForm = document.getElementById('depositForm');
  const depositMessage = document.getElementById('depositMessage');

  if (planSelect) {
    planSelect.innerHTML = `<option value="">Select a plan</option>` + PLANS.map(
      (plan) => `<option value="${plan.id}">${plan.label} · ${formatCurrency(plan.amount)}</option>`
    ).join('');

    const params = new URLSearchParams(window.location.search);
    const selectedPlan = params.get('plan');
    if (selectedPlan) {
      planSelect.value = selectedPlan;
      planSelect.dispatchEvent(new Event('change'));
    }

    planSelect.addEventListener('change', () => {
      const plan = PLANS.find((item) => item.id === planSelect.value);
      if (!plan) {
        amountPreview.textContent = '₦0.00';
        earnPreview.textContent = '₦0.00 / day';
        return;
      }
      amountPreview.textContent = formatCurrency(plan.amount);
      earnPreview.textContent = `${formatCurrency(plan.dailyEarn)} / day`;
    });
  }

  depositForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const planId = depositForm.depositPlan.value;
    const reference = depositForm.reference.value.trim();
    if (!planId || !reference) {
      depositMessage.textContent = 'Please select a plan and enter a reference.';
      depositMessage.className = 'form-note';
      return;
    }
    const plan = PLANS.find((item) => item.id === planId);
    if (!plan) return;
    const deposits = getStorage(STORAGE.deposits, []);
    deposits.unshift({
      id: generateId('dep'),
      userId: user.id,
      planId: plan.id,
      planName: plan.label,
      amount: plan.amount,
      dailyEarn: plan.dailyEarn,
      status: 'pending',
      reference,
      createdAt: new Date().toISOString(),
      approvedAt: null
    });
    setStorage(STORAGE.deposits, deposits);
    addNotification(user.id, 'Deposit Requested', `Your ${plan.label} investment request is pending approval.`);
    depositMessage.textContent = 'Your request is submitted. Admin will approve it soon.';
    depositMessage.className = 'form-note';
    depositForm.reset();
    amountPreview.textContent = '₦0.00';
    earnPreview.textContent = '₦0.00 / day';
    showToast('Deposit request sent', 'success');
  });
}

function initWithdraw() {
  const user = requireAuth();
  if (!user) return;
  const withdrawForm = document.getElementById('withdrawForm');
  const withdrawMessage = document.getElementById('withdrawMessage');

  withdrawForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const amount = Number(withdrawForm.amount.value);
    const bank = withdrawForm.bankName.value.trim();
    const account = withdrawForm.accountNumber.value.trim();
    const holder = withdrawForm.accountName.value.trim();

    if (!amount || amount < 1000 || !bank || !account || !holder) {
      withdrawMessage.textContent = 'Enter valid withdrawal details, and note the minimum is ₦1,000.';
      withdrawMessage.className = 'form-note';
      return;
    }
    if (amount > user.balance) {
      withdrawMessage.textContent = 'Your balance is too low for this withdrawal.';
      withdrawMessage.className = 'form-note';
      return;
    }

    const fee = Number((amount * 0.15).toFixed(2));
    const net = Number((amount - fee).toFixed(2));
    const withdrawals = getStorage(STORAGE.withdrawals, []);
    withdrawals.unshift({
      id: generateId('wit'),
      userId: user.id,
      amount,
      fee,
      netAmount: net,
      bankName: bank,
      bankAccount: account,
      bankAccountName: holder,
      status: 'pending',
      requestedAt: new Date().toISOString(),
      processedAt: null
    });
    setStorage(STORAGE.withdrawals, withdrawals);
    user.balance = Number(user.balance) - amount;
    updateUser(user);
    addNotification(user.id, 'Withdrawal Requested', `Your withdrawal of ${formatCurrency(amount)} is pending processing.`);
    withdrawMessage.textContent = `Withdrawal requested. Fee ${formatCurrency(fee)}. Net ${formatCurrency(net)}.`;
    withdrawMessage.className = 'form-note';
    withdrawForm.reset();
    showToast('Withdrawal requested', 'success');
  });
}

function initReferral() {
  const user = requireAuth();
  if (!user) return;
  const codeEl = document.getElementById('inviteCode');
  const linkEl = document.getElementById('inviteLink');
  const referralCount = document.getElementById('referralCount');
  const rewardValue = document.getElementById('rewardValue');
  const teamList = document.getElementById('teamList');

  const referrals = getStorage(STORAGE.users, []).filter((item) => item.referredBy === user.id);
  if (codeEl) codeEl.textContent = user.referralCode;
  if (linkEl) linkEl.textContent = `register.html?invite=${user.referralCode}`;
  if (referralCount) referralCount.textContent = referrals.length;
  if (rewardValue) rewardValue.textContent = formatCurrency(referrals.length * 1200);
  if (teamList) {
    teamList.innerHTML = referrals.length
      ? referrals
          .map(
            (member) => `
          <tr>
            <td>${member.name}</td>
            <td>${member.phone}</td>
            <td>${new Date(member.joinedAt).toLocaleDateString()}</td>
          </tr>`
          )
          .join('')
      : '<tr><td colspan="3" style="color: var(--muted); text-align:center; padding: 18px 0;">No referrals yet. Share your code to earn rewards.</td></tr>';
  }
}

function initProfile() {
  const user = requireAuth();
  if (!user) return;
  const profileName = document.getElementById('profileName');
  const profilePhone = document.getElementById('profilePhone');
  const profileCode = document.getElementById('profileCode');
  const bankName = document.getElementById('profileBankName');
  const bankAccount = document.getElementById('profileBankAccount');
  const bankHolder = document.getElementById('profileBankHolder');
  const profileMessage = document.getElementById('profileMessage');
  const profileForm = document.getElementById('profileForm');

  if (profileName) profileName.value = user.name;
  if (profilePhone) profilePhone.value = user.phone;
  if (profileCode) profileCode.textContent = user.referralCode;
  if (bankName) bankName.value = user.bankName || '';
  if (bankAccount) bankAccount.value = user.bankAccount || '';
  if (bankHolder) bankHolder.value = user.bankAccountName || '';

  profileForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    user.name = profileName.value.trim();
    user.bankName = bankName.value.trim();
    user.bankAccount = bankAccount.value.trim();
    user.bankAccountName = bankHolder.value.trim();
    updateUser(user);
    profileMessage.textContent = 'Profile details updated successfully.';
    profileMessage.className = 'form-note';
    showToast('Profile updated');
  });
}

function initTransactions() {
  const user = requireAuth();
  if (!user) return;
  const depositsTable = document.getElementById('depositsBody');
  const withdrawalTable = document.getElementById('withdrawalsBody');
  const noTransactions = document.getElementById('noTransactions');

  const deposits = getUserDeposits(user.id);
  const withdrawals = getUserWithdrawals(user.id);
  if (depositsTable) {
    depositsTable.innerHTML = deposits
      .map(
        (item) => `
        <tr>
          <td>${item.planName}</td>
          <td>${formatCurrency(item.amount)}</td>
          <td>${formatCurrency(item.dailyEarn)} / day</td>
          <td><span class="status-pill ${item.status}">${item.status}</span></td>
          <td>${new Date(item.createdAt).toLocaleDateString()}</td>
        </tr>`
      )
      .join('');
  }
  if (withdrawalTable) {
    withdrawalTable.innerHTML = withdrawals
      .map(
        (item) => `
        <tr>
          <td>${formatCurrency(item.amount)}</td>
          <td>${formatCurrency(item.fee)}</td>
          <td>${formatCurrency(item.netAmount)}</td>
          <td><span class="status-pill ${item.status}">${item.status}</span></td>
          <td>${new Date(item.requestedAt).toLocaleDateString()}</td>
        </tr>`
      )
      .join('');
  }
  if (noTransactions) {
    noTransactions.style.display = deposits.length || withdrawals.length ? 'none' : 'block';
  }
}

function initNotifications() {
  const user = requireAuth();
  if (!user) return;
  const container = document.getElementById('notificationsList');
  const messages = getUserNotifications(user.id);
  if (container) {
    container.innerHTML = messages.length
      ? messages
          .map(
            (item) => `
          <article class="notification-card">
            <div class="section-heading">
              <h2>${item.title}</h2>
              <span class="status-pill ${item.read ? 'approved' : 'pending'}">${item.read ? 'Read' : 'New'}</span>
            </div>
            <p>${item.message}</p>
            <p class="form-note">${new Date(item.createdAt).toLocaleString()}</p>
          </article>`
          )
          .join('')
      : '<p class="form-note">You do not have any notifications yet.</p>';
  }
}

function initSettings() {
  const user = requireAuth();
  if (!user) return;
  const signOutBtn = document.getElementById('signOutBtn');
  signOutBtn?.addEventListener('click', logout);
}

function initAdmin() {
  const user = requireAuth();
  if (!user) return;
  if (user.role !== 'admin') {
    window.location.href = 'dashboard.html';
    return;
  }

  const summaryUsers = document.getElementById('adminUserCount');
  const summaryPending = document.getElementById('adminPendingCount');
  const summaryVolume = document.getElementById('adminVolume');
  const depositBody = document.getElementById('adminDeposits');
  const withdrawalBody = document.getElementById('adminWithdrawals');
  const userBody = document.getElementById('adminUsers');

  const users = getStorage(STORAGE.users, []);
  const deposits = getStorage(STORAGE.deposits, []);
  const withdrawals = getStorage(STORAGE.withdrawals, []);

  if (summaryUsers) summaryUsers.textContent = users.length;
  if (summaryPending) summaryPending.textContent = deposits.filter((item) => item.status === 'pending').length + withdrawals.filter((item) => item.status === 'pending').length;
  if (summaryVolume) summaryVolume.textContent = formatCurrency(deposits.reduce((sum, item) => sum + item.amount, 0));

  if (depositBody) {
    depositBody.innerHTML = deposits
      .filter((item) => item.status === 'pending')
      .map(
        (item) => {
          const userInfo = users.find((u) => u.id === item.userId) || {};
          return `
          <tr>
            <td>${userInfo.name || 'Unknown'}</td>
            <td>${userInfo.phone || 'N/A'}</td>
            <td>${item.planName}</td>
            <td>${formatCurrency(item.amount)}</td>
            <td>${item.reference}</td>
            <td>${new Date(item.createdAt).toLocaleDateString()}</td>
            <td><button class="btn" onclick="handleApproveDeposit('${item.id}')">Approve</button></td>
          </tr>`;
        }
      )
      .join('') || '<tr><td colspan="7" style="text-align:center; color: var(--muted);">No pending deposit requests.</td></tr>';
  }

  if (withdrawalBody) {
    withdrawalBody.innerHTML = withdrawals
      .filter((item) => item.status === 'pending')
      .map(
        (item) => {
          const userInfo = users.find((u) => u.id === item.userId) || {};
          return `
          <tr>
            <td>${userInfo.name || 'Unknown'}</td>
            <td>${userInfo.phone || 'N/A'}</td>
            <td>${formatCurrency(item.amount)}</td>
            <td>${formatCurrency(item.fee)}</td>
            <td>${formatCurrency(item.netAmount)}</td>
            <td>${item.bankName}</td>
            <td>${item.bankAccount}</td>
            <td>${new Date(item.requestedAt).toLocaleDateString()}</td>
            <td><button class="btn" onclick="handleApproveWithdrawal('${item.id}')">Approve</button></td>
          </tr>`;
        }
      )
      .join('') || '<tr><td colspan="9" style="text-align:center; color: var(--muted);">No pending withdrawals.</td></tr>';
  }

  if (userBody) {
    userBody.innerHTML = users
      .map(
        (item) => `
        <tr>
          <td>${item.name}</td>
          <td>${item.phone}</td>
          <td>${item.role}</td>
          <td>${formatCurrency(item.balance)}</td>
          <td>${item.referrals?.length || 0}</td>
        </tr>`
      )
      .join('');
  }
}

window.handleApproveDeposit = (id) => {
  approveDeposit(id);
  showToast('Deposit approved', 'success');
  initAdmin();
};

window.handleApproveWithdrawal = (id) => {
  approveWithdrawal(id);
  showToast('Withdrawal approved', 'success');
  initAdmin();
};

window.addEventListener('DOMContentLoaded', initPage);

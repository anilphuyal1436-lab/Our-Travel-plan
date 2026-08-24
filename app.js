// ========================================================================
// SUPABASE CONFIG
// ========================================================================
const SUPABASE_URL = 'https://uehslijjaxueqddbzfob.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_B4TSV_E71G1hFtelBZZn1g_-Frbaqmr';
const isConfigured = SUPABASE_URL.startsWith('http') && SUPABASE_ANON_KEY.length > 20;
const sb = isConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let currentSelectedPackage = {};
let allRequests = [];
let currentFilteredRequests = [];
let currentUser = null;
let isAuthMode = 'login';

// Phase 4 Global Vars
let allCommunications = [];
let calendarMonth = new Date().getMonth();
let calendarYear = new Date().getFullYear();
let calendarTrips = [];
let allTrips = [];
let selectedRating = 0;

// ========================================================================
// TOAST NOTIFICATIONS
// ========================================================================
function showToast(message, type) {
    const stack = document.getElementById('toastStack');
    if (!stack) {
        // Fallback: create toast stack if missing
        const body = document.body;
        const newStack = document.createElement('div');
        newStack.className = 'toast-stack';
        newStack.id = 'toastStack';
        newStack.setAttribute('aria-live', 'polite');
        body.appendChild(newStack);
        const el = document.createElement('div');
        el.className = 'toast ' + (type === 'err' ? 'err' : type === 'ok' ? 'ok' : '');
        el.textContent = message;
        newStack.appendChild(el);
        setTimeout(function() { el.remove(); }, 5000);
        return;
    }
    const el = document.createElement('div');
    el.className = 'toast ' + (type === 'err' ? 'err' : type === 'ok' ? 'ok' : '');
    el.textContent = message;
    stack.appendChild(el);
    setTimeout(function() { el.remove(); }, 5000);
}

// ========================================================================
// SEND WELCOME EMAIL
// ========================================================================
async function sendWelcomeEmail(email, name) {
    try {
        await emailjs.send("service_u5n4wos", "template_welcome", {
            to_name: name || "Traveler",
            to_email: email,
        });
        console.log('✅ Welcome email sent to:', email);
        return true;
    } catch (err) {
        console.error('Welcome email error:', err);
        // Don't fail the flow if email fails
        return false;
    }
}

// ========================================================================
// SEND STATUS UPDATE EMAIL
// ========================================================================
async function sendStatusUpdateEmail(email, name, destination, status, refCode) {
    try {
        await emailjs.send("service_u5n4wos", "template_726mjin", {
            to_name: name || "Traveler",
            to_email: email,
            destination: destination || "Nepal Trip",
            new_status: status || "Updated",
            ref_code: refCode || "N/A"
        });
        console.log('✅ Status update email sent to:', email);
        return true;
    } catch (err) {
        console.error('Status update email error:', err);
        return false;
    }
}

// ========================================================================
// ADMIN ACTIONS – CONFIRM / CANCEL with Email
// ========================================================================
async function adminConfirmTrip(tripId) {
    if (!confirm('Are you sure you want to CONFIRM this trip?')) return;
    try {
        const { data: trip, error: fetchError } = await sb
            .from('trip_requests').select('*').eq('id', tripId).single();
        if (fetchError) throw fetchError;
        const { error } = await sb
            .from('trip_requests').update({ status: 'Confirmed' }).eq('id', tripId);
        if (error) throw error;
        if (trip.email) {
            await sendStatusUpdateEmail(trip.email, trip.name, trip.destinations || 'Nepal Trip', 'Confirmed', 'NPY-' + tripId.slice(-6).toUpperCase());
        }
        showToast('Trip confirmed!', 'ok');
        loadRequests();
    } catch (err) {
        showToast('Failed to confirm trip: ' + err.message, 'err');
    }
}

async function adminCancelTrip(tripId) {
    if (!confirm('Are you sure you want to CANCEL this trip?')) return;
    try {
        const { data: trip, error: fetchError } = await sb
            .from('trip_requests').select('*').eq('id', tripId).single();
        if (fetchError) throw fetchError;
        const { error } = await sb
            .from('trip_requests').update({ status: 'Cancelled' }).eq('id', tripId);
        if (error) throw error;
        if (trip.email) {
            await sendStatusUpdateEmail(trip.email, trip.name, trip.destinations || 'Nepal Trip', 'Cancelled', 'NPY-' + tripId.slice(-6).toUpperCase());
        }
        showToast('Trip cancelled.', 'ok');
        loadRequests();
    } catch (err) {
        showToast('Failed to cancel trip: ' + err.message, 'err');
    }
}

// ========================================================================
// RE-BOOK TRIP
// ========================================================================
async function rebookTrip(tripId) {
    try {
        const { data: trip, error: fetchError } = await sb
            .from('trip_requests').select('*').eq('id', tripId).single();
        if (fetchError) throw fetchError;
        const newBooking = {
            name: trip.name, phone: trip.phone, email: trip.email,
            travelers: trip.travelers, start_location: trip.start_location,
            destinations: trip.destinations, hotel: trip.hotel,
            special: '[RE-BOOKED: ' + trip.destinations + '] ' + (trip.special || ''),
            status: 'Planning', user_id: currentUser?.id || null
        };
        const { error } = await sb.from('trip_requests').insert([newBooking]);
        if (error) throw error;
        showToast('Trip re-booked successfully!', 'ok');
        showDashboard();
    } catch (err) {
        showToast('Failed to re-book trip: ' + err.message, 'err');
    }
}

// ========================================================================
// USER CANCEL TRIP
// ========================================================================
async function cancelTrip(tripId) {
    if (!confirm('Cancel this trip request?')) return;
    try {
        const { error } = await sb
            .from('trip_requests').update({ status: 'Cancelled' }).eq('id', tripId);
        if (error) throw error;
        showToast('Trip cancelled.', 'ok');
        await showDashboard();
    } catch (err) {
        showToast('Failed to cancel trip: ' + err.message, 'err');
    }
}

// ========================================================================
// VALIDATION
// ========================================================================
function validateStep(step) {
    const fields = document.querySelectorAll('.form-step[data-step="' + step + '"] .required-field');
    let firstInvalid = null;
    for (let field of fields) {
        if (!field.value || field.value === '') {
            field.style.borderColor = '#8a3a2f';
            field.style.backgroundColor = '#fdf1ef';
            if (!firstInvalid) firstInvalid = field;
        } else {
            field.style.borderColor = '';
            field.style.backgroundColor = '';
        }
    }
    if (firstInvalid) {
        firstInvalid.focus();
        showToast('Please fill in all required fields.', 'err');
        return false;
    }
    return true;
}

// ========================================================================
// ADMIN ACCESS CONTROL
// ========================================================================
function isUserAdmin(user) {
    if (!user) return false;
    return user.user_metadata?.role === 'admin' ||
           user.app_metadata?.role === 'admin' ||
           user.user_metadata?.is_admin === true;
}

// ========================================================================
// FORGOT PASSWORD
// ========================================================================
function showForgotPassword() {
    const formContent = document.getElementById('authFormContent');
    const forgotPanel = document.getElementById('forgotPasswordPanel');
    if (formContent) formContent.style.display = 'none';
    if (forgotPanel) forgotPanel.style.display = 'block';
    const errorEl = document.getElementById('forgotError');
    const successEl = document.getElementById('forgotSuccess');
    if (errorEl) errorEl.style.display = 'none';
    if (successEl) successEl.style.display = 'none';
}

function backToLogin() {
    const formContent = document.getElementById('authFormContent');
    const forgotPanel = document.getElementById('forgotPasswordPanel');
    if (formContent) formContent.style.display = 'block';
    if (forgotPanel) forgotPanel.style.display = 'none';
}

document.getElementById('forgotForm')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const email = document.getElementById('forgotEmail').value;
    const errorEl = document.getElementById('forgotError');
    const successEl = document.getElementById('forgotSuccess');
    const btn = document.getElementById('forgotSubmitBtn');
    if (errorEl) errorEl.style.display = 'none';
    if (successEl) successEl.style.display = 'none';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sending...'; }
    try {
        const { data, error } = await sb.auth.resetPasswordForEmail(email, {
            redirectTo: window.location.origin + window.location.pathname + '?reset=true',
        });
        if (error) throw error;
        if (successEl) {
            successEl.textContent = 'Password reset link sent! Check your email.';
            successEl.style.display = 'block';
        }
        showToast('Password reset email sent!', 'ok');
    } catch (err) {
        if (errorEl) {
            errorEl.textContent = err.message || 'Failed to send reset link.';
            errorEl.style.display = 'block';
        }
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = 'Send Reset Link'; }
    }
});

// ========================================================================
// USER AUTHENTICATION
// ========================================================================
async function registerUser(email, password, name) {
    try {
        const { data, error } = await sb.auth.signUp({
            email: email,
            password: password,
            options: {
                data: { full_name: name },
                emailRedirectTo: window.location.origin + window.location.pathname
            }
        });
        if (error) throw error;
        if (data.user) {
            await sendWelcomeEmail(email, name);
        }
        return { success: true, data: data };
    } catch (err) {
        return { success: false, error: err.message };
    }
}

async function loginUser(email, password) {
    try {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        return { success: true, data: data };
    } catch (err) {
        return { success: false, error: err.message };
    }
}

async function logoutUser() {
    try {
        await sb.auth.signOut();
        currentUser = null;
        updateUIForAuth(false);
        closeDashboard();
        closeProfile();
        closeAuthModal();
        const dropdown = document.getElementById('userDropdown');
        if (dropdown) dropdown.classList.remove('show');
        showToast('Logged out successfully', 'ok');
    } catch (err) {
        showToast('Error logging out.', 'err');
    }
}

function updateUIForAuth(isLoggedIn) {
    const userMenu = document.getElementById('userMenu');
    const authButtons = document.getElementById('authButtons');
    const planBtn = document.getElementById('planBtn');
    const mobileStaffLogin = document.getElementById('mobileStaffLogin');
    if (!userMenu || !authButtons) return;
    
    if (isLoggedIn && currentUser) {
        userMenu.style.display = 'flex';
        authButtons.style.display = 'none';
        if (planBtn) planBtn.style.display = 'inline-flex';
        
        const name = currentUser.user_metadata?.full_name || currentUser.email?.split('@')[0] || 'User';
        const firstLetter = name.charAt(0).toUpperCase();
        
        const avatar = document.getElementById('userAvatar');
        if (avatar) avatar.textContent = firstLetter;
        
        const greeting = document.getElementById('userGreetingText');
        if (greeting) greeting.textContent = 'Welcome, ' + name;
        
        // Auto-fill form fields
        const nameField = document.getElementById('name');
        const emailField = document.getElementById('email');
        const phoneField = document.getElementById('phone');
        if (nameField && currentUser.user_metadata?.full_name) nameField.value = currentUser.user_metadata.full_name;
        if (emailField && currentUser.email) emailField.value = currentUser.email;
        if (phoneField && currentUser.user_metadata?.phone) phoneField.value = currentUser.user_metadata.phone;
        
        if (mobileStaffLogin) {
            mobileStaffLogin.style.display = isUserAdmin(currentUser) ? 'block' : 'none';
        }
    } else {
        userMenu.style.display = 'none';
        authButtons.style.display = 'flex';
        if (planBtn) planBtn.style.display = 'none';
        if (mobileStaffLogin) mobileStaffLogin.style.display = 'block';
    }
}

function showAuthModal(mode) {
    isAuthMode = mode || 'login';
    const modal = document.getElementById('authModal');
    if (!modal) return;
    const title = document.getElementById('authTitle');
    const subtitle = document.getElementById('authSubtitle');
    const nameField = document.getElementById('nameField');
    const passwordField = document.getElementById('passwordField');
    const forgotLink = document.getElementById('forgotLink');
    const submitBtn = document.getElementById('authSubmitBtn');
    const switchLink = document.getElementById('authSwitch');
    const errorEl = document.getElementById('authError');
    const forgotPanel = document.getElementById('forgotPasswordPanel');
    const formContent = document.getElementById('authFormContent');
    if (forgotPanel) forgotPanel.style.display = 'none';
    if (formContent) formContent.style.display = 'block';
    if (errorEl) errorEl.style.display = 'none';
    const authForm = document.getElementById('authForm');
    if (authForm) authForm.reset();
    const successPanel = document.getElementById('authSuccessPanel');
    if (successPanel) successPanel.classList.remove('show');
    if (mode === 'register') {
        if (title) title.textContent = 'Create Account';
        if (subtitle) subtitle.textContent = 'Sign up to save your trips and preferences';
        if (nameField) nameField.style.display = 'block';
        if (passwordField) passwordField.style.display = 'block';
        if (forgotLink) forgotLink.style.display = 'none';
        if (submitBtn) submitBtn.textContent = 'Sign Up';
        if (switchLink) switchLink.textContent = 'Already have an account? Login';
    } else {
        if (title) title.textContent = 'Welcome Back';
        if (subtitle) subtitle.textContent = 'Login to your Nepal Yatra account';
        if (nameField) nameField.style.display = 'none';
        if (passwordField) passwordField.style.display = 'block';
        if (forgotLink) forgotLink.style.display = 'block';
        if (submitBtn) submitBtn.textContent = 'Login';
        if (switchLink) switchLink.textContent = "Don't have an account? Sign up";
    }
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
}

function closeAuthModal() {
    const modal = document.getElementById('authModal');
    if (modal) modal.classList.remove('active');
    const formContent = document.getElementById('authFormContent');
    if (formContent) formContent.style.display = 'block';
    const forgotPanel = document.getElementById('forgotPasswordPanel');
    if (forgotPanel) forgotPanel.style.display = 'none';
    const successPanel = document.getElementById('authSuccessPanel');
    if (successPanel) successPanel.classList.remove('show');
    const errorEl = document.getElementById('authError');
    if (errorEl) errorEl.style.display = 'none';
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
}

function switchAuthMode() {
    const isLogin = isAuthMode === 'login';
    showAuthModal(isLogin ? 'register' : 'login');
}

document.getElementById('authForm')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const email = document.getElementById('authEmail').value;
    const password = document.getElementById('authPassword').value;
    const name = document.getElementById('authName').value;
    const errorEl = document.getElementById('authError');
    const submitBtn = document.getElementById('authSubmitBtn');
    if (errorEl) errorEl.style.display = 'none';
    if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = '<span class="spinner"></span> Processing...'; }
    let result;
    if (isAuthMode === 'register') {
        if (!name) {
            if (errorEl) { errorEl.textContent = 'Please enter your full name.'; errorEl.style.display = 'block'; }
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Sign Up'; }
            return;
        }
        result = await registerUser(email, password, name);
    } else {
        result = await loginUser(email, password);
    }
    if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = isAuthMode === 'register' ? 'Sign Up' : 'Login'; }
    if (result.success) {
        currentUser = result.data.user;
        updateUIForAuth(true);
        const formContent = document.getElementById('authFormContent');
        if (formContent) formContent.style.display = 'none';
        const successPanel = document.getElementById('authSuccessPanel');
        if (successPanel) successPanel.classList.add('show');
        const successTitle = document.getElementById('authSuccessTitle');
        const successMsg = document.getElementById('authSuccessMsg');
        if (successTitle) successTitle.textContent = isAuthMode === 'register' ? 'Account Created!' : 'Welcome Back!';
        if (successMsg) successMsg.textContent = isAuthMode === 'register' ?
            'Your account has been created successfully. You are now logged in.' :
            'You are now logged in to your Nepal Yatra account.';
        showToast(isAuthMode === 'register' ? 'Account created successfully!' : 'Logged in successfully!', 'ok');
    } else {
        if (errorEl) { errorEl.textContent = result.error || 'Authentication failed. Please try again.'; errorEl.style.display = 'block'; }
    }
});

// ========================================================================
// USER DROPDOWN
// ========================================================================
function toggleUserDropdown() {
    const dropdown = document.getElementById('userDropdown');
    if (dropdown) {
        dropdown.classList.toggle('show');
    }
}

// Close dropdown when clicking outside
document.addEventListener('click', function(e) {
    const dropdown = document.getElementById('userDropdown');
    const userMenu = document.getElementById('userMenu');
    if (!dropdown || !userMenu) return;
    if (!userMenu.contains(e.target)) {
        dropdown.classList.remove('show');
    }
});

// ========================================================================
// DASHBOARD (Customer)
// ========================================================================
async function showDashboard() {
    if (!sb) { showToast('Supabase not configured.', 'err'); return; }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
        showToast('Session expired. Please login again.', 'err');
        currentUser = null;
        updateUIForAuth(false);
        showAuthModal('login');
        const dropdown = document.getElementById('userDropdown');
        if (dropdown) dropdown.classList.remove('show');
        return;
    }
    currentUser = session.user;
    const dropdown = document.getElementById('userDropdown');
    if (dropdown) dropdown.classList.remove('show');
    
    try {
        const { data, error } = await sb
            .from('trip_requests')
            .select('*')
            .eq('email', currentUser.email)
            .order('created_at', { ascending: false });
        if (error) throw error;
        allTrips = data || [];
        
        const dashName = document.getElementById('dashName');
        const dashEmail = document.getElementById('dashEmail');
        const dashAvatar = document.getElementById('dashAvatar');
        const dashTotal = document.getElementById('dashTotal');
        const dashUpcoming = document.getElementById('dashUpcoming');
        const dashCompleted = document.getElementById('dashCompleted');
        
        if (dashName) dashName.textContent = currentUser.user_metadata?.full_name || currentUser.email;
        if (dashEmail) dashEmail.textContent = currentUser.email;
        if (dashAvatar) dashAvatar.textContent = (currentUser.user_metadata?.full_name || currentUser.email).charAt(0).toUpperCase();
        if (dashTotal) dashTotal.textContent = data ? data.length : 0;
        if (dashUpcoming) dashUpcoming.textContent = data ? data.filter(t => t.status === 'Planning' || t.status === 'Quoted').length : 0;
        if (dashCompleted) dashCompleted.textContent = data ? data.filter(t => t.status === 'Confirmed').length : 0;
        
        const history = document.getElementById('tripHistory');
        if (history) {
            if (!data || data.length === 0) {
                history.innerHTML = '<p style="opacity:.6;text-align:center;padding:20px;">No trips booked yet.</p>';
            } else {
                history.innerHTML = data.map(trip => {
                    const canCancel = trip.status !== 'Cancelled' && trip.status !== 'Confirmed';
                    const isCompleted = trip.status === 'Confirmed' || trip.status === 'Cancelled';
                    let statusClass = (trip.status || 'planning').toLowerCase();
                    let statusIcon = '';
                    if (statusClass === 'planning') statusIcon = '⏳';
                    else if (statusClass === 'quoted') statusIcon = '📋';
                    else if (statusClass === 'confirmed') statusIcon = '✅';
                    else if (statusClass === 'cancelled') statusIcon = '✕';
                    else if (statusClass === 'lost') statusIcon = '⚠️';
                    return `
                        <div class="trip-history-item">
                            <div class="trip-info">
                                <strong>${trip.destinations || 'Nepal Trip'}</strong>
                                <span style="opacity:.6;font-size:12px;display:block;">${trip.start_date || 'Dates TBD'} ${trip.end_date ? '→ ' + trip.end_date : ''}</span>
                                ${trip.hotel ? `<span style="opacity:.5;font-size:11px;display:block;">🏨 ${trip.hotel}</span>` : ''}
                                ${trip.special ? `<span style="opacity:.4;font-size:11px;display:block;">📝 ${trip.special.substring(0,60)}${trip.special.length>60?'...':''}</span>` : ''}
                            </div>
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span class="trip-status ${statusClass}">${statusIcon} ${trip.status || 'Planning'}</span>
                                ${canCancel ? `<button class="btn btn-ghost" style="padding:4px 10px; font-size:10px; color:#8a3a2f; border-color:#8a3a2f;" onclick="cancelTrip('${trip.id}')">✕ Cancel</button>` : ''}
                                ${isCompleted ? `<button class="btn btn-primary" style="padding:4px 10px; font-size:10px;" onclick="rebookTrip('${trip.id}')">🔄 Re-book</button>` : ''}
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }
        
        const modal = document.getElementById('dashboardModal');
        if (modal) {
            modal.classList.add('active');
            const content = modal.querySelector('.dashboard-content');
            if (content) {
                content.style.maxHeight = '60vh';
                content.style.overflowY = 'auto';
            }
        }
        
        document.body.style.overflow = 'hidden';
        document.body.classList.add('modal-open');
        
    } catch (err) {
        showToast('Error loading trips: ' + err.message, 'err');
    }
}

function closeDashboard() {
    const modal = document.getElementById('dashboardModal');
    if (modal) modal.classList.remove('active');
    const details = document.getElementById('tripDetailsContainer');
    if (details) details.style.display = 'none';
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
}

// ========================================================================
// PROFILE
// ========================================================================
function showProfile() {
    if (!sb) { showToast('Supabase not configured.', 'err'); return; }
    sb.auth.getSession().then(({ data: { session } }) => {
        if (!session) {
            showToast('Session expired.', 'err');
            currentUser = null;
            updateUIForAuth(false);
            showAuthModal('login');
            const dropdown = document.getElementById('userDropdown');
            if (dropdown) dropdown.classList.remove('show');
            return;
        }
        currentUser = session.user;
        const dropdown = document.getElementById('userDropdown');
        if (dropdown) dropdown.classList.remove('show');
        const profileName = document.getElementById('profileName');
        const profilePhone = document.getElementById('profilePhone');
        if (profileName) profileName.value = currentUser?.user_metadata?.full_name || '';
        if (profilePhone) profilePhone.value = currentUser?.user_metadata?.phone || '';
        const modal = document.getElementById('profileModal');
        if (modal) modal.classList.add('active');
        document.body.style.overflow = 'hidden';
        document.body.classList.add('modal-open');
    });
}

function closeProfile() {
    const modal = document.getElementById('profileModal');
    if (modal) modal.classList.remove('active');
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
}

async function updateProfile() {
    if (!sb) { showToast('Supabase not configured.', 'err'); return; }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
        showToast('Session expired.', 'err');
        currentUser = null;
        updateUIForAuth(false);
        closeProfile();
        showAuthModal('login');
        return;
    }
    currentUser = session.user;
    const name = document.getElementById('profileName').value;
    const phone = document.getElementById('profilePhone').value;
    try {
        const { error } = await sb.auth.updateUser({ data: { full_name: name, phone: phone } });
        if (error) {
            if (error.message && error.message.includes('Auth session missing')) throw new Error('Session expired');
            throw error;
        }
        currentUser.user_metadata.full_name = name;
        currentUser.user_metadata.phone = phone;
        updateUIForAuth(true);
        showToast('Profile updated!', 'ok');
        closeProfile();
    } catch (err) {
        if (err.message && err.message.includes('Session expired')) {
            showToast('Session expired.', 'err');
            currentUser = null;
            updateUIForAuth(false);
            closeProfile();
            showAuthModal('login');
        } else {
            showToast('Error updating profile: ' + err.message, 'err');
        }
    }
}

// ========================================================================
// AUTH STATE LISTENER
// ========================================================================
if (isConfigured) {
    sb.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
            if (session) {
                currentUser = session.user;
                updateUIForAuth(true);
                const onAdminPage = !!document.getElementById('adminPage');
                if (onAdminPage) {
                    if (isUserAdmin(session.user)) {
                        showAdminShell();
                    } else {
                        const gate = document.getElementById('gate');
                        const shell = document.getElementById('adminShell');
                        const errorEl = document.getElementById('loginError');
                        if (gate) gate.style.display = 'block';
                        if (shell) shell.classList.remove('active');
                        if (errorEl) {
                            errorEl.textContent = 'This account does not have admin privileges.';
                            errorEl.style.display = 'block';
                        }
                    }
                }
            }
        } else if (event === 'SIGNED_OUT') {
            currentUser = null;
            updateUIForAuth(false);
            closeDashboard();
            closeProfile();
            closeAuthModal();
            const onAdminPage = !!document.getElementById('adminPage');
            if (onAdminPage) {
                const gate = document.getElementById('gate');
                const shell = document.getElementById('adminShell');
                const errorEl = document.getElementById('loginError');
                if (gate) gate.style.display = 'block';
                if (shell) shell.classList.remove('active');
                if (errorEl) errorEl.style.display = 'none';
            }
        }
    });
    sb.auth.getSession().then(({ data: { session } }) => {
        if (session) {
            currentUser = session.user;
            updateUIForAuth(true);
        }
    });
}

// ========================================================================
// ADMIN ACCESS FUNCTIONS
// ========================================================================
async function attemptAdminLogin() {
    const email = document.getElementById('staffEmail').value;
    const password = document.getElementById('staffPassword').value;
    const errorEl = document.getElementById('loginError');
    if (!isConfigured) {
        if (errorEl) { errorEl.textContent = 'Supabase not configured.'; errorEl.style.display = 'block'; }
        return;
    }
    try {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const user = data.user;
        if (!isUserAdmin(user)) {
            await sb.auth.signOut();
            if (errorEl) { errorEl.textContent = 'Access denied. Admin privileges required.'; errorEl.style.display = 'block'; }
            showToast('Access denied.', 'err');
            return;
        }
        if (errorEl) errorEl.style.display = 'none';
        currentUser = user;
        showAdminShell();
        showToast('Welcome Admin!', 'ok');
    } catch (err) {
        if (errorEl) { errorEl.textContent = 'Invalid email or password.'; errorEl.style.display = 'block'; }
    }
}

function goAdmin() { window.location.href = 'admin.html'; }
function goPublic() { window.location.href = 'index.html'; }

function initAdminGate() {
    window.scrollTo(0, 0);
    if (!isConfigured) {
        const warn = document.getElementById('setupWarn');
        if (warn) warn.style.display = 'block';
        return;
    }
    sb.auth.getSession().then(({ data: { session } }) => {
        if (session && isUserAdmin(session.user)) {
            currentUser = session.user;
            showAdminShell();
        } else if (session && !isUserAdmin(session.user)) {
            const gate = document.getElementById('gate');
            const shell = document.getElementById('adminShell');
            const errorEl = document.getElementById('loginError');
            const emailField = document.getElementById('staffEmail');
            const passwordField = document.getElementById('staffPassword');
            if (gate) gate.style.display = 'block';
            if (shell) shell.classList.remove('active');
            if (errorEl) {
                errorEl.textContent = 'This account does not have admin privileges.';
                errorEl.style.display = 'block';
            }
            if (emailField) emailField.value = '';
            if (passwordField) passwordField.value = '';
        } else {
            const gate = document.getElementById('gate');
            const shell = document.getElementById('adminShell');
            if (gate) gate.style.display = 'block';
            if (shell) shell.classList.remove('active');
        }
    });
}

function showAdminShell() {
    const gate = document.getElementById('gate');
    const shell = document.getElementById('adminShell');
    if (gate) gate.style.display = 'none';
    if (shell) shell.classList.add('active');
    loadRequests();
    loadCommunications();
    loadCalendar();
    loadAnalytics();
}

function hideAdminShell() {
    const gate = document.getElementById('gate');
    const shell = document.getElementById('adminShell');
    const emailField = document.getElementById('staffEmail');
    const passwordField = document.getElementById('staffPassword');
    const errorEl = document.getElementById('loginError');
    if (gate) gate.style.display = 'block';
    if (shell) shell.classList.remove('active');
    if (emailField) emailField.value = '';
    if (passwordField) passwordField.value = '';
    if (errorEl) errorEl.style.display = 'none';
}

async function logoutAdmin() {
    try {
        await sb.auth.signOut();
        currentUser = null;
        hideAdminShell();
        goPublic();
        showToast('Logged out of admin', 'ok');
    } catch (err) {
        showToast('Error logging out.', 'err');
    }
}

// ========================================================================
// MOBILE MENU
// ========================================================================
function toggleMobileMenu() {
    const btn = document.getElementById('hamburgerBtn');
    const drawer = document.getElementById('mobileDrawer');
    if (!drawer || !btn) return;
    const open = drawer.classList.toggle('open');
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = '';
}

function closeMobileMenu() {
    const drawer = document.getElementById('mobileDrawer');
    const btn = document.getElementById('hamburgerBtn');
    if (drawer) drawer.classList.remove('open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
}

function toggleFaq(btn) { 
    if (btn) btn.parentElement.classList.toggle('open'); 
}

// ========================================================================
// SEASON TIP
// ========================================================================
function showSeasonTip() {
    const date = document.getElementById('startDate')?.value;
    const tipEl = document.getElementById('seasonTip');
    if (!date || !tipEl) return;
    const month = new Date(date).getMonth();
    let tip = '';
    if (month >= 10 || month <= 1) tip = '❄️ Winter (Nov-Feb): Cold but clear skies. Pack warm layers!';
    else if (month >= 2 && month <= 4) tip = '🌸 Spring (Mar-May): Blooming rhododendrons, perfect trekking weather.';
    else if (month >= 5 && month <= 7) tip = '☔ Monsoon (Jun-Aug): Lush greenery. Mustang is rain-shadow, great option!';
    else tip = '🍂 Autumn (Sep-Oct): Crystal clear views, best time for photography.';
    tipEl.textContent = tip;
    tipEl.style.display = 'block';
}

// ========================================================================
// DATE HELPERS
// ========================================================================
(function setDateMins() {
    const today = new Date().toISOString().split('T')[0];
    var sd = document.getElementById('startDate');
    var msd = document.getElementById('modalStartDate');
    if (sd) sd.min = today;
    if (msd) msd.min = today;
})();

// ========================================================================
// BOOKING MODAL
// ========================================================================
function openBookingDashboard(pkgName, startLoc, destLoc, hotelSelectId, durationDays) {
    const chosenHotel = document.getElementById(hotelSelectId) ? document.getElementById(hotelSelectId).value : 'Standard / 3★';
    currentSelectedPackage = { pkgName, startLoc, destLoc, hotel: chosenHotel, durationDays: durationDays || 3 };
    const title = document.getElementById('modalPkgTitle');
    const hotelPref = document.getElementById('modalHotelPref');
    if (title) title.textContent = pkgName;
    if (hotelPref) hotelPref.value = chosenHotel;
    const formContent = document.getElementById('modalFormContent');
    const successPanel = document.getElementById('modalSuccessPanel');
    if (formContent) formContent.style.display = 'block';
    if (successPanel) successPanel.classList.remove('show');
    const modal = document.getElementById('bookingModal');
    if (modal) modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    if (currentUser) {
        const nameField = document.getElementById('modalName');
        const emailField = document.getElementById('modalEmail');
        const phoneField = document.getElementById('modalPhone');
        if (nameField) nameField.value = currentUser.user_metadata?.full_name || '';
        if (emailField) emailField.value = currentUser.email || '';
        if (phoneField) phoneField.value = currentUser.user_metadata?.phone || '';
    }
    window._lastFocusedBeforeModal = document.activeElement;
    setTimeout(function() { 
        var first = document.getElementById('modalName'); 
        if (first) first.focus(); 
    }, 50);
}

function closeBookingDashboard() {
    const modal = document.getElementById('bookingModal');
    if (modal) modal.classList.remove('active');
    const form = document.getElementById('modalBookingForm');
    if (form) form.reset();
    const formContent = document.getElementById('modalFormContent');
    const successPanel = document.getElementById('modalSuccessPanel');
    if (formContent) formContent.style.display = 'block';
    if (successPanel) successPanel.classList.remove('show');
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
    if (window._lastFocusedBeforeModal && window._lastFocusedBeforeModal.focus) { 
        window._lastFocusedBeforeModal.focus(); 
    }
}

document.getElementById('modalBookingForm')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    const btn = document.getElementById('modalSubmitBtn');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Submitting...'; }
    const selectedHotel = document.getElementById('modalHotelPref')?.value || 'Standard / 3★';
    const modalStartDateVal = document.getElementById('modalStartDate')?.value;
    const modalName = document.getElementById('modalName')?.value;
    const modalEmail = document.getElementById('modalEmail')?.value;
    const modalPhone = document.getElementById('modalPhone')?.value;
    let calculatedEndDate = null;
    if (modalStartDateVal && currentSelectedPackage.durationDays) {
        let sDate = new Date(modalStartDateVal);
        sDate.setDate(sDate.getDate() + currentSelectedPackage.durationDays);
        calculatedEndDate = sDate.toISOString().split('T')[0];
    }
    const bookingData = {
        name: modalName || '', phone: modalPhone || '', email: modalEmail || null,
        travelers: document.getElementById('modalTravelers')?.value || '',
        start_location: currentSelectedPackage.startLoc || '',
        destinations: currentSelectedPackage.destLoc || '',
        start_date: modalStartDateVal ? modalStartDateVal : null,
        end_date: calculatedEndDate,
        hotel: selectedHotel,
        special: '[FEATURED PACKAGE: ' + currentSelectedPackage.pkgName + ' | HOTEL: ' + selectedHotel + ']',
        status: 'Planning', user_id: currentUser?.id || null
    };
    if (isConfigured) {
        try {
            const { error } = await sb.from('trip_requests').insert([bookingData]);
            if (error) throw error;
            if (modalEmail) {
                try {
                    let tripDetails = "";
                    tripDetails += "📋 Package: " + (currentSelectedPackage.pkgName || 'Nepal Trip') + "\n";
                    tripDetails += "📅 Duration: " + (currentSelectedPackage.durationDays || 3) + " Days\n";
                    tripDetails += "📍 From: " + (currentSelectedPackage.startLoc || 'Not specified') + "\n";
                    tripDetails += "🏔️ To: " + (currentSelectedPackage.destLoc || 'Not specified') + "\n";
                    tripDetails += "🏨 Hotel: " + (selectedHotel || 'Standard / 3★') + "\n";
                    tripDetails += "👥 Travelers: " + (document.getElementById('modalTravelers')?.value || 'Not specified') + "\n";
                    tripDetails += "📆 Start: " + (modalStartDateVal || 'TBD') + "\n";
                    if (calculatedEndDate) tripDetails += "📆 End: " + calculatedEndDate + "\n";
                    await emailjs.send("service_u5n4wos", "template_wi2nufm", {
                        to_name: modalName || 'Traveler',
                        to_email: modalEmail,
                        message: tripDetails
                    });
                    console.log('✅ Confirmation email sent to:', modalEmail);
                } catch (emailErr) { console.error('EmailJS error:', emailErr); }
            }
            const onAdminPage = !!document.getElementById('adminPage');
            if (onAdminPage) loadRequests();
            showToast('Request submitted!', 'ok');
        } catch (err) {
            console.error('Error submitting package booking:', err);
            showToast('Failed to save request. Please try WhatsApp.', 'err');
        }
    }
    if (btn) { btn.disabled = false; btn.innerHTML = 'Submit for Custom Price Quote →'; }
    const formContent = document.getElementById('modalFormContent');
    const successPanel = document.getElementById('modalSuccessPanel');
    if (formContent) formContent.style.display = 'none';
    if (successPanel) successPanel.classList.add('show');
});

// ========================================================================
// FORM HELPERS
// ========================================================================
function handleLocationChange() {
    const startVal = document.getElementById('start')?.value;
    const destSelect = document.getElementById('dest');
    if (!destSelect) return;
    for (let i = 0; i < destSelect.options.length; i++) {
        const opt = destSelect.options[i];
        if (opt.value === startVal && startVal !== '') { 
            opt.disabled = true; 
            if (destSelect.value === startVal) destSelect.value = ''; 
        } else { 
            opt.disabled = false; 
        }
    }
}

function selectPackage(val) {
    const destSelect = document.getElementById('dest');
    if (!val) { 
        const endDate = document.getElementById('endDate'); 
        if (endDate) endDate.readOnly = false; 
        return; 
    }
    if (val.includes('Pokhara')) { 
        const start = document.getElementById('start');
        if (start) start.value = 'Kathmandu'; 
        handleLocationChange(); 
        if (destSelect) destSelect.value = 'Pokhara'; 
    }
    else if (val.includes('Chitwan')) { 
        const start = document.getElementById('start');
        if (start) start.value = 'Kathmandu'; 
        handleLocationChange(); 
        if (destSelect) destSelect.value = 'Chitwan'; 
    }
    else if (val.includes('Mustang')) { 
        const start = document.getElementById('start');
        if (start) start.value = 'Pokhara'; 
        handleLocationChange(); 
        if (destSelect) destSelect.value = 'Mustang'; 
    }
    autoCalculateDates();
}

function autoCalculateDates() {
    const pkgSelect = document.getElementById('packageSelect');
    if (!pkgSelect) return;
    const duration = parseInt(pkgSelect.options[pkgSelect.selectedIndex]?.getAttribute('data-duration') || '0', 10);
    const startInput = document.getElementById('startDate');
    const endInput = document.getElementById('endDate');
    if (!startInput || !endInput) return;
    if (duration > 0) {
        let startDateObj = startInput.value ? new Date(startInput.value) : new Date();
        if (!startInput.value) { 
            startDateObj.setDate(startDateObj.getDate() + 1); 
            startInput.value = startDateObj.toISOString().split('T')[0]; 
        }
        const endDateObj = new Date(startDateObj);
        endDateObj.setDate(startDateObj.getDate() + duration);
        endInput.value = endDateObj.toISOString().split('T')[0];
        endInput.min = startInput.value;
        endInput.readOnly = true;
    } else {
        endInput.readOnly = false;
    }
}

document.getElementById('startDate')?.addEventListener('change', function() {
    const endDateInput = document.getElementById('endDate');
    if (endDateInput) endDateInput.min = this.value;
    const pkgSelect = document.getElementById('packageSelect');
    if (!pkgSelect) return;
    const duration = parseInt(pkgSelect.options[pkgSelect.selectedIndex]?.getAttribute('data-duration') || '0', 10);
    if (duration > 0 && this.value) {
        const endDateObj = new Date(this.value);
        endDateObj.setDate(endDateObj.getDate() + duration);
        endDateInput.value = endDateObj.toISOString().split('T')[0];
    } else if (endDateInput.value && endDateInput.value < this.value) {
        endDateInput.value = this.value;
    }
    showSeasonTip();
});

// ========================================================================
// FORM SUBMISSION – CUSTOM TRIP
// ========================================================================
function goStep(step) {
    if (step > 1 && !validateStep(1)) return;
    if (step > 2 && !validateStep(2)) return;
    document.querySelectorAll('.form-step').forEach(el => el.classList.remove('active'));
    const target = document.querySelector('.form-step[data-step="' + step + '"]');
    if (target) target.classList.add('active');
    document.querySelectorAll('.step-dot').forEach(el => {
        var s = parseInt(el.dataset.step, 10);
        el.classList.remove('active', 'done');
        if (s === step) el.classList.add('active');
        else if (s < step) el.classList.add('done');
    });
    document.querySelectorAll('.step-line').forEach((el, i) => el.classList.toggle('done', i < step - 1));
    if (step === 3) updateReview();
    const card = document.querySelector('.card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateReview() {
    var fields = {
        'Name': document.getElementById('name')?.value || '—',
        'Phone': document.getElementById('phone')?.value || '—',
        'Email': document.getElementById('email')?.value || '—',
        'Travelers': document.getElementById('travelers')?.value || '—',
        'From': document.getElementById('start')?.value || '—',
        'To': document.getElementById('dest')?.value || '—',
        'Package': document.getElementById('packageSelect')?.value || 'Custom',
        'Start date': document.getElementById('startDate')?.value || '—',
        'End date': document.getElementById('endDate')?.value || '—',
        'Vehicle': document.getElementById('vehicle')?.value || 'Recommended',
        'Hotel': document.getElementById('hotel')?.value || 'Recommended',
        'Budget': document.getElementById('budget')?.value || 'Not sure',
        'Activities': document.getElementById('activities')?.value || 'None',
        'Dietary': document.getElementById('dietary')?.value || '—',
        'Special': document.getElementById('special')?.value || 'None'
    };
    var container = document.getElementById('reviewContent');
    if (!container) return;
    container.innerHTML = Object.keys(fields).map(k => '<div><strong>' + escapeHtml(k) + ':</strong></div><div>' + escapeHtml(fields[k]) + '</div>').join('');
}

function updatePriceEstimate() {
    var el = document.getElementById('priceEstimate');
    var textEl = document.getElementById('estimateText');
    if (!el || !textEl) return;
    var start = document.getElementById('start')?.value;
    var dest = document.getElementById('dest')?.value;
    var pkg = document.getElementById('packageSelect')?.value;
    var hotel = document.getElementById('hotel')?.value;
    var budget = document.getElementById('budget')?.value;
    var travelers = document.getElementById('travelers')?.value;
    var basePerDay = 80;
    if (pkg?.includes('Mustang')) basePerDay = 140;
    else if (pkg?.includes('Pokhara')) basePerDay = 90;
    else if (pkg?.includes('Chitwan')) basePerDay = 85;
    var hotelMult = 1;
    if (hotel?.includes('Luxury')) hotelMult = 2.2;
    else if (hotel?.includes('Comfort')) hotelMult = 1.6;
    else if (hotel?.includes('Standard')) hotelMult = 1.2;
    else if (hotel?.includes('Budget')) hotelMult = 0.8;
    var budgetMult = 1;
    if (budget === 'Premium') budgetMult = 1.4;
    else if (budget === 'Comfort') budgetMult = 1.2;
    else if (budget === 'Standard') budgetMult = 1.0;
    else if (budget === 'Budget') budgetMult = 0.7;
    var travelerDiscount = 1;
    if (travelers === '1') travelerDiscount = 1.2;
    else if (travelers === '2') travelerDiscount = 1.0;
    else if (travelers === '3-4') travelerDiscount = 0.9;
    else if (travelers === '5-8') travelerDiscount = 0.8;
    else if (travelers === '9-14') travelerDiscount = 0.7;
    else if (travelers === '15+') travelerDiscount = 0.6;
    var duration = 0;
    if (pkg?.includes('4 Days')) duration = 4;
    else if (pkg?.includes('3 Days')) duration = 3;
    else if (pkg?.includes('7 Days')) duration = 7;
    else {
        var sVal = document.getElementById('startDate')?.value;
        var eVal = document.getElementById('endDate')?.value;
        if (sVal && eVal) { 
            var d1 = new Date(sVal); 
            var d2 = new Date(eVal); 
            var diffTime = Math.abs(d2 - d1);
            duration = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
        }
    }
    if (start && dest && duration > 0 && !isNaN(duration) && duration < 365) {
        var estimated = Math.round(basePerDay * duration * hotelMult * budgetMult * travelerDiscount);
        var min = Math.round(estimated * 0.75);
        var max = Math.round(estimated * 1.25);
        el.classList.add('show');
        textEl.textContent = '$' + min + ' – $' + max + ' per person';
    } else {
        el.classList.remove('show');
    }
}

function resetForm() {
    const tripForm = document.getElementById('tripForm');
    if (tripForm) tripForm.style.display = 'block';
    const form = document.getElementById('tripForm');
    if (form) form.reset();
    const endDate = document.getElementById('endDate');
    if (endDate) endDate.readOnly = false;
    const successPanel = document.getElementById('successPanel');
    const notice = document.getElementById('notice');
    const priceEstimate = document.getElementById('priceEstimate');
    const seasonTip = document.getElementById('seasonTip');
    if (successPanel) successPanel.classList.remove('show');
    if (notice) notice.classList.remove('show');
    if (priceEstimate) priceEstimate.classList.remove('show');
    if (seasonTip) seasonTip.style.display = 'none';
    document.querySelectorAll('.required-field').forEach(f => { 
        f.style.borderColor = ''; 
        f.style.backgroundColor = ''; 
    });
    if (currentUser) {
        const nameField = document.getElementById('name');
        const emailField = document.getElementById('email');
        const phoneField = document.getElementById('phone');
        if (nameField && currentUser.user_metadata?.full_name) nameField.value = currentUser.user_metadata.full_name;
        if (emailField && currentUser.email) emailField.value = currentUser.email;
        if (phoneField && currentUser.user_metadata?.phone) phoneField.value = currentUser.user_metadata.phone;
    }
    goStep(1);
}

document.getElementById('tripForm')?.addEventListener('submit', async function(e) {
    e.preventDefault();
    if (!validateStep(1) || !validateStep(2)) { 
        showToast('Please fill in all required fields.', 'err'); 
        return; 
    }
    var btn = document.getElementById('submitBtn');
    var n = document.getElementById('notice');
    if (n) n.classList.remove('show');
    if (!isConfigured) {
        if (n) { n.className = 'notice notice-err show'; n.textContent = 'Backend not connected.'; }
        return;
    }
    if (document.getElementById('company')?.value) {
        const tripForm = document.getElementById('tripForm');
        const successPanel = document.getElementById('successPanel');
        const refChip = document.getElementById('refChip');
        if (tripForm) tripForm.style.display = 'none';
        if (successPanel) successPanel.classList.add('show');
        if (refChip) refChip.textContent = 'Reference: pending';
        return;
    }
    var selectedPkg = document.getElementById('packageSelect')?.value;
    var userSpecial = document.getElementById('special')?.value;
    var combinedSpecial = selectedPkg ? ('[PACKAGE: ' + selectedPkg + '] ' + userSpecial) : userSpecial;
    var startDateVal = document.getElementById('startDate')?.value;
    var endDateVal = document.getElementById('endDate')?.value;
    var userEmail = document.getElementById('email')?.value || null;
    var d = {
        name: document.getElementById('name')?.value || '',
        phone: document.getElementById('phone')?.value || '',
        email: userEmail,
        travelers: document.getElementById('travelers')?.value || '',
        start_location: document.getElementById('start')?.value || '',
        destinations: document.getElementById('dest')?.value || '',
        start_date: startDateVal ? startDateVal : null,
        end_date: endDateVal ? endDateVal : null,
        vehicle: document.getElementById('vehicle')?.value || null,
        hotel: document.getElementById('hotel')?.value || null,
        budget: document.getElementById('budget')?.value || null,
        activities: document.getElementById('activities')?.value || null,
        special: combinedSpecial || null,
        dietary: document.getElementById('dietary')?.value || null,
        status: 'Planning', user_id: currentUser?.id || null
    };
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Sending...'; }
    try {
        const { error } = await sb.from('trip_requests').insert([d]);
        if (error) throw error;
        if (userEmail) {
            try {
                let tripDetails = "";
                tripDetails += "📋 Destination: " + (d.destinations || 'Nepal Trip') + "\n";
                tripDetails += "📍 Starting from: " + (d.start_location || 'Not specified') + "\n";
                tripDetails += "📅 Start Date: " + (d.start_date || 'TBD') + "\n";
                tripDetails += "📅 End Date: " + (d.end_date || 'TBD') + "\n";
                tripDetails += "👥 Travelers: " + (d.travelers || 'Not specified') + "\n";
                tripDetails += "🏨 Hotel: " + (d.hotel || 'Not specified') + "\n";
                if (d.vehicle && d.vehicle !== '') tripDetails += "🚗 Vehicle: " + d.vehicle + "\n";
                if (selectedPkg && selectedPkg !== '') tripDetails += "📦 Package: " + selectedPkg + "\n";
                if (d.special && d.special !== '') tripDetails += "📝 Special: " + d.special + "\n";
                if (d.budget && d.budget !== '') tripDetails += "💰 Budget: " + d.budget + "\n";
                if (d.activities && d.activities !== '') tripDetails += "🎯 Activities: " + d.activities + "\n";
                if (d.dietary && d.dietary !== 'None' && d.dietary !== '') tripDetails += "🍽️ Dietary: " + d.dietary + "\n";
                await emailjs.send("service_u5n4wos", "template_wi2nufm", {
                    to_name: d.name,
                    to_email: userEmail,
                    message: tripDetails
                });
                console.log('✅ Confirmation email sent to:', userEmail);
            } catch (emailErr) { console.error("EmailJS error:", emailErr); }
        }
        const tripForm = document.getElementById('tripForm');
        const successPanel = document.getElementById('successPanel');
        const refChip = document.getElementById('refChip');
        if (tripForm) tripForm.style.display = 'none';
        if (successPanel) successPanel.classList.add('show');
        if (refChip) refChip.textContent = 'Reference: NPY-' + Date.now().toString().slice(-6).toUpperCase();
        showToast('Request submitted successfully!', 'ok');
    } catch (err) {
        console.error('Could not save trip request:', err);
        if (n) { n.className = 'notice notice-err show'; n.textContent = 'Something went wrong. Please try again.'; }
        showToast('Error submitting request.', 'err');
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = 'Submit trip request →'; }
    }
});

// ========================================================================
// ADMIN REQUESTS
// ========================================================================
async function loadRequests() {
    var listEl = document.getElementById('reqList');
    if (!isConfigured || !listEl) return;
    // Show loading
    listEl.innerHTML = '<div class="empty-state"><div class="spinner" style="margin:0 auto;"></div><p>Loading requests...</p></div>';
    try {
        const { data, error } = await sb.from('trip_requests').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        allRequests = data || [];
        if (!data || data.length === 0) {
            listEl.innerHTML = '<div class="empty-state"><h3>No requests found</h3></div>';
            updateKpis([]);
            return;
        }
        renderRequests(data);
        updateKpis(data);
    } catch (err) {
        console.error('Could not load requests:', err);
        listEl.innerHTML = '<div class="empty-state"><p style="color:#8a3a2f;">Error fetching data.</p></div>';
    }
}

function filterRequests() {
    const search = document.getElementById('adminSearch')?.value?.toLowerCase() || '';
    const statusFilter = document.getElementById('adminFilter')?.value || 'all';
    let filtered = allRequests;
    if (search) {
        filtered = filtered.filter(r => (r.name && r.name.toLowerCase().includes(search)) || (r.phone && r.phone.includes(search)));
    }
    if (statusFilter !== 'all') {
        filtered = filtered.filter(r => r.status === statusFilter);
    }
    currentFilteredRequests = filtered;
    renderRequests(filtered);
    updateKpis(filtered);
}

function renderRequests(requests) {
    var listEl = document.getElementById('reqList');
    if (!listEl) return;
    if (!requests || requests.length === 0) {
        listEl.innerHTML = '<div class="empty-state"><h3>No matching requests</h3></div>';
        return;
    }
    listEl.innerHTML = '';
    requests.forEach(function(r) {
        var card = document.createElement('div');
        card.className = 'req-card';
        var route = (r.start_location || '—') + ' → ' + (r.destinations || '—');
        var dates = (r.start_date || '—') + (r.end_date ? (' → ' + r.end_date) : '');
        const status = r.status || 'Planning';
        const isPlanning = status === 'Planning';
        const isQuoted = status === 'Quoted';
        const isConfirmed = status === 'Confirmed';
        const isCancelled = status === 'Cancelled';
        const isLost = status === 'Lost';
        let actionsHtml = '';
        actionsHtml += `<select class="status-sel status-${status.toLowerCase()}" onchange="updateStatus('${r.id}', this.value, this)">
            ${['Planning','Quoted','Confirmed','Lost','Cancelled'].map(s => '<option value="'+s+'"'+(s===status?' selected':'')+'>'+s+'</option>').join('')}
        </select>`;
        if (isPlanning || isQuoted) {
            actionsHtml += `<button class="btn btn-success btn-sm" onclick="adminConfirmTrip('${r.id}')">✓ Confirm</button>`;
            actionsHtml += `<button class="btn btn-danger btn-sm" onclick="adminCancelTrip('${r.id}')">✕ Cancel</button>`;
        } else if (isConfirmed) {
            actionsHtml += `<span style="font-size:11px; opacity:0.7; color:#166534;">✅ Confirmed</span>`;
        } else if (isCancelled) {
            actionsHtml += `<span style="font-size:11px; opacity:0.7; color:#991b1b;">✕ Cancelled</span>`;
        } else if (isLost) {
            actionsHtml += `<span style="font-size:11px; opacity:0.7; color:#991b1b;">⚠️ Lost</span>`;
        }
        if (r.phone) {
            actionsHtml += `<button class="btn btn-ghost btn-sm" style="padding:4px 10px;font-size:11px;" onclick="quickWhatsApp('${escapeHtml(r.phone)}', '${escapeHtml(r.name)}', '${escapeHtml(r.destinations)}', '${(r.start_date ? Math.ceil((new Date(r.end_date || r.start_date) - new Date(r.start_date)) / 86400000) : 3)}')">💬</button>`;
        }
        card.innerHTML =
            '<div><div class="who">' + escapeHtml(r.name || 'Unnamed traveler') + '</div><div class="meta">' + escapeHtml(r.travelers || '?') + ' travelers · ' + escapeHtml(r.phone || r.email || 'no contact') + '</div></div>' +
            '<div><div class="route">' + escapeHtml(route) + '</div><div class="tag">' + escapeHtml(dates) + '</div></div>' +
            '<div><div class="route">Hotel: ' + escapeHtml(r.hotel || 'Not sure') + '</div><div class="tag">Note: ' + escapeHtml(r.special || 'Standard') + '</div></div>' +
            '<div class="actions">' + actionsHtml + '</div>';
        listEl.appendChild(card);
    });
}

function updateKpis(requests) {
    const kpiTotal = document.getElementById('kpiTotal');
    const kpiPlanning = document.getElementById('kpiPlanning');
    const kpiQuoted = document.getElementById('kpiQuoted');
    const kpiConfirmed = document.getElementById('kpiConfirmed');
    const kpiLost = document.getElementById('kpiLost');
    const kpiCancelled = document.getElementById('kpiCancelled');
    const kpiTopDest = document.getElementById('kpiTopDest');
    
    if (kpiTotal) kpiTotal.textContent = requests.length;
    if (kpiPlanning) kpiPlanning.textContent = requests.filter(r => r.status === 'Planning').length;
    if (kpiQuoted) kpiQuoted.textContent = requests.filter(r => r.status === 'Quoted').length;
    if (kpiConfirmed) kpiConfirmed.textContent = requests.filter(r => r.status === 'Confirmed').length;
    if (kpiLost) kpiLost.textContent = requests.filter(r => r.status === 'Lost').length;
    if (kpiCancelled) kpiCancelled.textContent = requests.filter(r => r.status === 'Cancelled').length;
    
    // Top Destination
    const destCount = {};
    requests.forEach(r => { if (r.destinations) destCount[r.destinations] = (destCount[r.destinations] || 0) + 1; });
    const top = Object.entries(destCount).sort((a,b) => b[1] - a[1]).slice(0,3);
    if (kpiTopDest) kpiTopDest.textContent = top.map(([d,c]) => `${d}(${c})`).join(' ') || '-';
}

async function updateStatus(id, newStatus, selEl) {
    try {
        const { data: trip, error: fetchError } = await sb.from('trip_requests').select('*').eq('id', id).single();
        if (fetchError) throw fetchError;
        const { error } = await sb.from('trip_requests').update({ status: newStatus }).eq('id', id);
        if (error) throw error;
        selEl.className = 'status-sel status-' + newStatus.toLowerCase();
        loadRequests();
        if (trip.email && newStatus !== trip.status) {
            await sendStatusUpdateEmail(trip.email, trip.name, trip.destinations || 'Nepal Trip', newStatus, 'NPY-' + id.slice(-6).toUpperCase());
        }
        showToast('Status updated to ' + newStatus + '.', 'ok');
    } catch (err) {
        showToast('Could not update status: ' + err.message, 'err');
    }
}

function quickWhatsApp(phone, name, packageName, duration) {
    if (!phone) { showToast('No phone number.', 'err'); return; }
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (!cleanPhone || cleanPhone.length < 7) { showToast('Invalid phone number.', 'err'); return; }
    const text = `Namaste ${name || 'Traveler'}! 🙏\n\nThank you for reaching out to Nepal Yatra regarding the *${packageName || 'Nepal Tour'}* (${duration || 3} Days).\n\nWe are preparing your custom quote. Let us know if you have any special requirements!`;
    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
}

function exportRequests() {
    const data = currentFilteredRequests.length > 0 ? currentFilteredRequests : allRequests;
    if (!data || data.length === 0) { showToast('No data to export.', 'err'); return; }
    const headers = ['Name', 'Phone', 'Email', 'Travelers', 'From', 'To', 'Start Date', 'End Date', 'Hotel', 'Budget', 'Activities', 'Special', 'Status'];
    const rows = data.map(r => [
        r.name || '', r.phone || '', r.email || '', r.travelers || '',
        r.start_location || '', r.destinations || '', r.start_date || '', r.end_date || '',
        r.hotel || '', r.budget || '', r.activities || '', r.special || '', r.status || ''
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.map(c => {
        const cleaned = String(c || '').replace(/[^\x20-\x7E]/g, '');
        return '"' + cleaned.replace(/"/g, '""') + '"';
    }).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'nepal-yatra-requests-' + new Date().toISOString().split('T')[0] + '.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Export complete!', 'ok');
}

function escapeHtml(str) { 
    return String(str).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); 
}

// ========================================================================
// PHASE 4 – TAB SWITCHING, COMMS, CALENDAR, ANALYTICS
// ========================================================================
function switchAdminTab(tab) {
    document.querySelectorAll('.admin-tab-content').forEach(el => el.style.display = 'none');
    const contentMap = {
        'requests': 'tabRequestsContent',
        'itinerary': 'tabItineraryContent',
        'calendar': 'tabCalendarContent',
        'communications': 'tabCommunicationsContent',
        'analytics': 'tabAnalyticsContent'
    };
    const content = document.getElementById(contentMap[tab]);
    if (content) content.style.display = 'block';
    document.querySelectorAll('.admin-tabs .btn').forEach(btn => {
        btn.className = 'btn btn-ghost';
        btn.style.cssText = 'padding:8px 16px; font-size:13px;';
    });
    const buttonMap = {
        'requests': 'tabRequests',
        'itinerary': 'tabItinerary',
        'calendar': 'tabCalendar',
        'communications': 'tabCommunications',
        'analytics': 'tabAnalytics'
    };
    const activeBtn = document.getElementById(buttonMap[tab]);
    if (activeBtn) {
        activeBtn.className = 'btn btn-primary';
        activeBtn.style.cssText = 'padding:8px 16px; font-size:13px;';
    }
    if (tab === 'calendar') loadCalendar();
    if (tab === 'communications') loadCommunications();
    if (tab === 'analytics') loadAnalytics();
    if (tab === 'itinerary') loadItineraryBuilder();
}

// ========================================================================
// ITINERARY BUILDER
// ========================================================================
let currentItineraryTripId = null;
let itineraryDays = [];

function loadItineraryBuilder() {
    // This is a placeholder for the itinerary builder
    // In a real implementation, this would load existing itineraries
    console.log('Itinerary builder loaded');
}

// ========================================================================
// COMMUNICATION HUB
// ========================================================================
async function saveCommunication() {
    const name = document.getElementById('commCustomerName').value.trim();
    const type = document.getElementById('commType').value;
    const message = document.getElementById('commMessage').value.trim();
    if (!name || !message) { showToast('Please fill in all fields.', 'err'); return; }
    const data = { customer_name: name, type: type, message: message, sent_by: currentUser?.email || 'admin', sent_at: new Date().toISOString() };
    try {
        const { error } = await sb.from('communications').insert([data]);
        if (error) throw error;
        showToast('Communication logged!', 'ok');
        closeCommModal();
        loadCommunications();
    } catch (err) { 
        showToast('Failed to log communication: ' + err.message, 'err'); 
    }
}

function closeCommModal() {
    const modal = document.getElementById('commModal');
    if (modal) modal.classList.remove('active');
    const form = document.getElementById('commForm');
    if (form) form.reset();
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
}

function showNewCommModal() {
    const modal = document.getElementById('commModal');
    if (modal) modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
}

async function loadCommunications() {
    if (!isConfigured) return;
    const container = document.getElementById('commList');
    if (!container) return;
    container.innerHTML = '<div class="empty-state"><div class="spinner" style="margin:0 auto;"></div><p>Loading communications...</p></div>';
    try {
        const { data, error } = await sb.from('communications').select('*').order('sent_at', { ascending: false });
        if (error) throw error;
        allCommunications = data || [];
        renderCommunications(data);
    } catch (err) { 
        console.error('Error loading communications:', err);
        container.innerHTML = '<div class="empty-state"><p style="color:#8a3a2f;">Error loading communications.</p></div>';
    }
}

function renderCommunications(comms) {
    const container = document.getElementById('commList');
    if (!container) return;
    if (!comms || comms.length === 0) {
        container.innerHTML = '<div class="empty-state"><h3>No communications yet</h3><p>Log your first customer interaction.</p></div>';
        return;
    }
    container.innerHTML = comms.map(c => `
        <div class="comm-item">
            <div class="comm-left">
                <div class="comm-name">${escapeHtml(c.customer_name || 'Unknown')}</div>
                <div class="comm-message">${escapeHtml(c.message || '')}</div>
            </div>
            <div class="comm-right">
                <span class="comm-badge ${c.type || 'note'}">${c.type || 'note'}</span>
                <span class="comm-time">${c.sent_at ? new Date(c.sent_at).toLocaleString() : ''}</span>
                ${c.sent_by ? `<span style="font-size:11px; opacity:.4;">by ${escapeHtml(c.sent_by)}</span>` : ''}
            </div>
        </div>
    `).join('');
}

function filterCommunications() {
    const search = document.getElementById('commSearch')?.value?.toLowerCase() || '';
    const filter = document.getElementById('commFilter')?.value || 'all';
    let filtered = allCommunications || [];
    if (search) { filtered = filtered.filter(c => c.customer_name?.toLowerCase().includes(search)); }
    if (filter !== 'all') { filtered = filtered.filter(c => c.type === filter); }
    renderCommunications(filtered);
}

// ========================================================================
// CALENDAR
// ========================================================================
async function loadCalendar() {
    if (!isConfigured) return;
    try {
        const { data, error } = await sb.from('trip_requests').select('*').in('status', ['Planning', 'Quoted', 'Confirmed']).order('start_date', { ascending: true });
        if (error) throw error;
        calendarTrips = data || [];
        renderCalendar(calendarMonth, calendarYear);
    } catch (err) { 
        console.error('Error loading calendar:', err);
    }
}

function changeCalendarMonth(delta) {
    calendarMonth += delta;
    if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
    else if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
    renderCalendar(calendarMonth, calendarYear);
}

function renderCalendar(month, year) {
    const title = document.getElementById('calendarMonthTitle');
    const grid = document.getElementById('calendarGrid');
    if (title) {
        const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
        title.textContent = monthNames[month] + ' ' + year;
    }
    if (!grid) return;
    grid.innerHTML = '';
    ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(day => {
        const d = document.createElement('div');
        d.style.cssText = 'font-weight:700; text-align:center; padding:8px; font-size:12px;';
        d.textContent = day;
        grid.appendChild(d);
    });
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    for (let i = 0; i < firstDay; i++) {
        const d = document.createElement('div'); 
        d.className = 'calendar-day empty'; 
        grid.appendChild(d);
    }
    for (let day = 1; day <= daysInMonth; day++) {
        const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
        const d = document.createElement('div'); 
        d.className = 'calendar-day'; 
        if (isToday) { 
            d.style.borderColor = '#2f6f4f'; 
            d.style.borderWidth = '2px'; 
        }
        const num = document.createElement('span'); 
        num.className = 'day-number'; 
        num.textContent = day; 
        if (isToday) num.style.color = '#2f6f4f'; 
        d.appendChild(num);
        const trips = calendarTrips.filter(t => {
            if (!t.start_date) return false;
            const tripDate = new Date(t.start_date);
            return tripDate.getFullYear() === year && tripDate.getMonth() === month && tripDate.getDate() === day;
        });
        trips.slice(0,2).forEach(trip => {
            const tripEl = document.createElement('div'); 
            tripEl.className = `day-trip ${(trip.status || 'planning').toLowerCase()}`;
            tripEl.textContent = trip.destinations || 'Trip';
            tripEl.title = `${trip.name || 'Customer'} - ${trip.destinations}`;
            tripEl.onclick = (e) => { e.stopPropagation(); showTripOnCalendar(trip); };
            d.appendChild(tripEl);
        });
        if (trips.length > 2) {
            const more = document.createElement('div'); 
            more.className = 'day-trip';
            more.textContent = `+${trips.length - 2} more`;
            more.style.cssText = 'font-size:8px; opacity:0.5; background:transparent;';
            d.appendChild(more);
        }
        grid.appendChild(d);
    }
}

function showTripOnCalendar(trip) {
    const details = document.getElementById('calendarTripDetails');
    const info = document.getElementById('calendarTripInfo');
    if (!details || !info) return;
    details.style.display = 'block';
    info.innerHTML = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <div><strong>Customer:</strong> ${escapeHtml(trip.name || 'N/A')}</div>
            <div><strong>Phone:</strong> ${escapeHtml(trip.phone || 'N/A')}</div>
            <div><strong>Destination:</strong> ${escapeHtml(trip.destinations || 'N/A')}</div>
            <div><strong>Status:</strong> <span class="trip-status ${(trip.status || 'planning').toLowerCase()}">${trip.status || 'Planning'}</span></div>
            <div><strong>Travelers:</strong> ${escapeHtml(trip.travelers || 'N/A')}</div>
            <div><strong>Hotel:</strong> ${escapeHtml(trip.hotel || 'Not specified')}</div>
            <div style="grid-column:1/-1;"><strong>Dates:</strong> ${trip.start_date || 'TBD'} ${trip.end_date ? '→ ' + trip.end_date : ''}</div>
            ${trip.special ? `<div style="grid-column:1/-1;"><strong>Notes:</strong> ${escapeHtml(trip.special)}</div>` : ''}
        </div>
        <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-primary btn-sm" onclick="switchAdminTab('requests')" style="padding:4px 12px;font-size:11px;">📋 View Request</button>
            <button class="btn btn-ghost btn-sm" onclick="quickWhatsApp('${escapeHtml(trip.phone)}', '${escapeHtml(trip.name)}', '${escapeHtml(trip.destinations)}', 3)" style="padding:4px 12px;font-size:11px;">💬 WhatsApp</button>
        </div>
    `;
}

// ========================================================================
// AUTOMATED REMINDERS & FOLLOW-UPS
// ========================================================================
async function sendTripReminders() {
    if (!confirm('Send reminder emails to customers with trips in the next 7 days?')) return;
    const today = new Date();
    const sevenDaysLater = new Date(); 
    sevenDaysLater.setDate(today.getDate() + 7);
    try {
        const { data: trips, error } = await sb
            .from('trip_requests')
            .select('*')
            .eq('status', 'Confirmed')
            .gte('start_date', today.toISOString().split('T')[0])
            .lte('start_date', sevenDaysLater.toISOString().split('T')[0]);
        if (error) { showToast('Error fetching trips.', 'err'); return; }
        if (trips.length === 0) { showToast('No upcoming trips to remind.', 'ok'); return; }
        let sentCount = 0;
        for (const trip of trips) {
            try {
                await emailjs.send("service_u5n4wos", "template_wi2nufm", {
                    to_name: trip.name,
                    to_email: trip.email,
                    message: `🔔 Reminder: Your trip to ${trip.destinations} starts on ${trip.start_date}. Check your dashboard for details.`
                });
                sentCount++;
            } catch (err) { console.error('Failed to send reminder to', trip.email, err); }
        }
        showToast(`Sent ${sentCount} reminder(s).`, 'ok');
    } catch (err) {
        showToast('Error sending reminders.', 'err');
    }
}

async function sendFollowUps() {
    if (!confirm('Send follow-up emails to customers who completed trips in the last 7 days?')) return;
    const today = new Date();
    const sevenDaysAgo = new Date(); 
    sevenDaysAgo.setDate(today.getDate() - 7);
    try {
        const { data: trips, error } = await sb
            .from('trip_requests')
            .select('*')
            .eq('status', 'Confirmed')
            .lte('end_date', today.toISOString().split('T')[0])
            .gte('end_date', sevenDaysAgo.toISOString().split('T')[0]);
        if (error) { showToast('Error fetching completed trips.', 'err'); return; }
        if (trips.length === 0) { showToast('No completed trips to follow up.', 'ok'); return; }
        let sentCount = 0;
        for (const trip of trips) {
            try {
                await emailjs.send("service_u5n4wos", "template_wi2nufm", {
                    to_name: trip.name,
                    to_email: trip.email,
                    message: `🌟 How was your trip to ${trip.destinations}? We'd love your feedback! Please leave a review in your dashboard.`
                });
                sentCount++;
            } catch (err) { console.error('Failed to send follow-up to', trip.email, err); }
        }
        showToast(`Sent ${sentCount} follow-up(s).`, 'ok');
    } catch (err) {
        showToast('Error sending follow-ups.', 'err');
    }
}

// ========================================================================
// ANALYTICS
// ========================================================================
async function loadAnalytics() {
    if (!isConfigured) return;
    try {
        const { data, error } = await sb.from('trip_requests').select('*');
        if (error) throw error;
        const all = data || [];
        const total = all.length;
        const confirmed = all.filter(t => t.status === 'Confirmed').length;
        const conversion = total > 0 ? Math.round((confirmed / total) * 100) : 0;
        let avgTravelers = 0;
        if (total > 0) {
            const sum = all.reduce((s, t) => {
                const num = parseInt(t.travelers);
                return s + (isNaN(num) ? 0 : num);
            }, 0);
            avgTravelers = Math.round(sum / total);
        }
        const anaTotal = document.getElementById('anaTotal');
        const anaConfirmed = document.getElementById('anaConfirmed');
        const anaConversion = document.getElementById('anaConversion');
        const anaAvgTravelers = document.getElementById('anaAvgTravelers');
        if (anaTotal) anaTotal.textContent = total;
        if (anaConfirmed) anaConfirmed.textContent = confirmed;
        if (anaConversion) anaConversion.textContent = conversion + '%';
        if (anaAvgTravelers) anaAvgTravelers.textContent = avgTravelers;
        
        // Top destinations
        const destCount = {};
        all.forEach(t => { if (t.destinations) destCount[t.destinations] = (destCount[t.destinations] || 0) + 1; });
        const top = Object.entries(destCount).sort((a,b) => b[1] - a[1]).slice(0,5);
        const topEl = document.getElementById('anaTopDest');
        if (topEl) {
            topEl.innerHTML = top.map(([d,c]) => `<span style="background:var(--paper-2); padding:6px 14px; border-radius:20px; font-size:13px;">${escapeHtml(d)} (${c})</span>`).join('') || '<span style="opacity:.5;">No data</span>';
        }
        
        // Monthly trend (last 6 months)
        const monthlyData = {};
        all.forEach(t => {
            if (t.created_at) {
                const m = new Date(t.created_at).toLocaleString('default', { month: 'short' });
                monthlyData[m] = (monthlyData[m] || 0) + 1;
            }
        });
        const months = Object.keys(monthlyData).slice(-6);
        const maxVal = Math.max(...Object.values(monthlyData), 1);
        const trendEl = document.getElementById('anaMonthlyTrend');
        if (trendEl) {
            if (months.length === 0) { trendEl.innerHTML = '<p style="opacity:.5;">No data yet</p>'; }
            else {
                trendEl.innerHTML = months.map(m => {
                    const val = monthlyData[m] || 0;
                    const height = Math.max(10, (val / maxVal) * 90);
                    return `<div class="ana-bar" style="height:${height}px;" title="${m}: ${val} bookings"><span class="bar-label">${m}</span></div>`;
                }).join('');
            }
        }
    } catch (err) { 
        console.error('Error loading analytics:', err);
    }
}

// ========================================================================
// CLOSE MODALS WITH ESCAPE KEY
// ========================================================================
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
        if (document.getElementById('bookingModal')?.classList.contains('active')) {
            closeBookingDashboard();
        } else if (document.getElementById('commModal')?.classList.contains('active')) {
            closeCommModal();
        } else if (document.getElementById('dashboardModal')?.classList.contains('active')) {
            closeDashboard();
        } else if (document.getElementById('profileModal')?.classList.contains('active')) {
            closeProfile();
        } else if (document.getElementById('authModal')?.classList.contains('active')) {
            closeAuthModal();
        }
    }
});

// ========================================================================
// INIT
// ========================================================================
document.addEventListener('DOMContentLoaded', function() {
    const onAdminPage = !!document.getElementById('adminPage');
    if (onAdminPage) {
        initAdminGate();
        return;
    }
    if (isConfigured) {
        sb.auth.getSession().then(({ data: { session } }) => {
            if (session) {
                currentUser = session.user;
                updateUIForAuth(true);
            }
        });
    }
});
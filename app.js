import Dexie from 'https://cdn.jsdelivr.net/npm/dexie@4.0.1/+esm';

// 1. DATABASE SETUP
const db = new Dexie('AttendanceOracleDB');
db.version(1).stores({
    timetable: '++id, day, subject',
    logs: '++id, date, subjectId, subjectName, status'
});

// 2. CORE: REFRESH ALL INSIGHTS & TOTALS
window.refreshOracleInsights = async function() {
    const statsContainer = document.getElementById('oracle-stats');
    const totalPercentText = document.getElementById('total-percent');
    const progressBar = document.getElementById('total-progress-bar');
    const statusMsg = document.getElementById('global-status-msg');

    const allLogs = await db.logs.toArray();
    const timetable = await db.timetable.toArray();

    statsContainer.innerHTML = ""; 

    if (timetable.length === 0) {
        statsContainer.innerHTML = '<p class="empty-msg">Add subjects to see your safety scores...</p>';
        return;
    }

    // GLOBAL CALCULATION
    const conductedLogs = allLogs.filter(l => l.status === 'Attended' || l.status === 'Absent');
    const totalAttended = conductedLogs.filter(l => l.status === 'Attended').length;
    const globalPercent = conductedLogs.length === 0 ? 0 : ((totalAttended / conductedLogs.length) * 100).toFixed(1);

    if (progressBar) {
        progressBar.style.width = `${globalPercent}%`;
        totalPercentText.innerText = `${globalPercent}%`;
        totalPercentText.style.color = globalPercent >= 75 ? "#10b981" : "#ef4444";
        statusMsg.innerText = globalPercent >= 75 ? "Status: Safe" : "Status: Below 75%";
    }

    // SUBJECT-WISE CARDS
    for (const item of timetable) {
        const subjectLogs = allLogs.filter(log => log.subjectId === item.id);
        const attended = subjectLogs.filter(log => log.status === 'Attended').length;
        const absent = subjectLogs.filter(log => log.status === 'Absent').length;
        const pending = subjectLogs.filter(log => log.status === 'Pending').length;
        
        const conducted = attended + absent;
        const percentage = conducted === 0 ? 0 : ((attended / conducted) * 100).toFixed(1);
        const color = percentage >= 75 ? "#10b981" : "#ef4444";

        // Oracle Skip Logic
        let maxSkips = 0;
        const totalPotential = attended + absent + pending;
        for (let s = 0; s <= pending; s++) {
            if (totalPotential > 0 && ((attended + (pending - s)) / totalPotential) >= 0.75) {
                maxSkips = s;
            } else { break; }
        }

        const card = document.createElement('div');
        card.className = "insight-card";
        card.style.borderLeft = `4px solid ${color}`;
        card.innerHTML = `
            <div style="display: flex; justify-content: space-between;">
                <div><strong>${item.subject}</strong><br><small style="color:#94a3b8">${item.day}</small></div>
                <div style="text-align:right"><span style="color:${color}; font-weight:800">${percentage}%</span><br><small>${attended}/${conducted}</small></div>
            </div>
            <div style="margin-top:10px; font-size:0.75rem; color:#38bdf8; border-top:1px solid #334155; padding-top:5px;">
                Oracle: Skip ${maxSkips} more classes.
            </div>
        `;
        statsContainer.appendChild(card);
    }
}

// 3. ADVANCED AUTOMATION (Start to End Date)
window.runAdvancedAutomation = async function() {
    const startStr = document.getElementById('semester-start').value;
    const endStr = document.getElementById('semester-end').value;

    if (!startStr || !endStr) return alert("Select both Start and End dates!");

    const startDate = new Date(startStr);
    const endDate = new Date(endStr);
    const weeklyPlan = await db.timetable.toArray();

    if (weeklyPlan.length === 0) return alert("Add subjects to Weekly Plan first!");

    let currentDate = new Date(startDate);
    let added = 0;

    while (currentDate <= endDate) {
        const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        const dayName = dayNames[currentDate.getDay()];
        const subjects = weeklyPlan.filter(s => s.day === dayName);

        for (const sub of subjects) {
            const dateKey = currentDate.toISOString().split('T')[0];
            const exists = await db.logs.where({ date: dateKey, subjectId: sub.id }).count();
            if (exists === 0) {
                await db.logs.add({ date: dateKey, subjectId: sub.id, subjectName: sub.subject, status: 'Pending' });
                added++;
            }
        }
        currentDate.setDate(currentDate.getDate() + 1);
    }
    alert(`Success: ${added} classes mapped.`);
    location.reload();
}

// 4. TIMETABLE LOGIC
window.addSubjectToWeek = async function() {
    const day = document.getElementById('day-select').value;
    const subject = document.getElementById('subject-input').value;
    if (!subject) return;
    await db.timetable.add({ day, subject });
    document.getElementById('subject-input').value = "";
    window.refreshOracleInsights();
};

// 5. ATTENDANCE LOGIC
window.markStatus = async function(logId, status) {
    await db.logs.update(logId, { status });
    location.reload(); 
};

window.openDailyLog = async function(dateStr) {
    const modal = document.getElementById('attendance-modal');
    const list = document.getElementById('modal-subjects-list');
    document.getElementById('modal-date-title').innerText = dateStr;
    list.innerHTML = "";

    const logs = await db.logs.where({ date: dateStr }).toArray();
    logs.forEach(log => {
        const div = document.createElement('div');
        div.style.marginBottom = "15px";
        div.innerHTML = `
            <div style="margin-bottom:5px"><strong>${log.subjectName}</strong> (${log.status})</div>
            <div style="display:flex; gap:5px">
                <button onclick="markStatus(${log.id}, 'Attended')" style="background:#10b981; color:white; border:none; padding:5px; flex:1; border-radius:4px; cursor:pointer">P</button>
                <button onclick="markStatus(${log.id}, 'Absent')" style="background:#ef4444; color:white; border:none; padding:5px; flex:1; border-radius:4px; cursor:pointer">A</button>
                <button onclick="markStatus(${log.id}, 'No Class')" style="background:#475569; color:white; border:none; padding:5px; flex:1; border-radius:4px; cursor:pointer">N/C</button>
            </div>
        `;
        list.appendChild(div);
    });
    modal.classList.remove('hidden');
};

window.closeModal = () => document.getElementById('attendance-modal').classList.add('hidden');

window.resetAllData = async function() {
    if (confirm("Wipe everything?")) {
        await db.timetable.clear();
        await db.logs.clear();
        location.reload();
    }
}

// 6. INITIALIZE CALENDAR
document.addEventListener('DOMContentLoaded', async function() {
    const logs = await db.logs.toArray();
    const calendarEl = document.getElementById('calendar');
    
    // We create a new "Calendar" object and store it in the 'calendar' variable
    const calendar = new FullCalendar.Calendar(calendarEl, {
        initialView: 'dayGridMonth',
        
        // CUSTOM HEADER: Moves title to the left and removes the 'today' button
        headerToolbar: { 
        // This puts the Title first, then the buttons
        left: 'title prev,next', 
        center: '', 
        right: '' 
},
        
        // MAP DATA: Converts your database logs into colored dots on the calendar
        events: logs.map(l => ({
            title: l.subjectName,
            start: l.date,
            // Green if Present, Red if Absent, Blue if Pending
            color: l.status === 'Attended' ? '#10b981' : (l.status === 'Absent' ? '#ef4444' : '#3b82f6')
        })),

        // INTERACTION: What happens when you click a date or an event
        dateClick: (info) => window.openDailyLog(info.dateStr),
        eventClick: (info) => window.openDailyLog(info.event.startStr),
        
        height: 'parent' // Makes the calendar fill the whole container
    });

    // This command actually draws the calendar on your screen
    calendar.render();
    
    // Refresh the sidebar scores immediately
    window.refreshOracleInsights();
});
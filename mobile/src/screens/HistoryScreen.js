const React = require('react');
const { useState, useEffect, useCallback, useMemo } = React;
const {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} = require('react-native');
const {
  fetchHistory,
  setDayAttendance,
  formatTime24h,
  formatDateReadable,
} = require('../api');

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STATUS_OPTIONS = [
  { id: 'WFO', label: 'WFO (Office)' },
  { id: 'WFH', label: 'WFH (Remote)' },
  { id: 'HOLIDAY', label: 'Public Holiday' },
  { id: 'LEAVE', label: 'Leave' },
  { id: '', label: 'On-Call / Note Only' },
];

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function HistoryScreen({ statusData, onRefreshStatus, theme = 'light' }) {
  const isDark = theme === 'dark';
  const todayDateStr =
    statusData?.today?.date || new Date().toISOString().slice(0, 10);
  const defaultMonth = todayDateStr.slice(0, 7);

  const [month, setMonth] = useState(defaultMonth);
  const [records, setRecords] = useState([]);
  const [availableMonthsList, setAvailableMonthsList] = useState([]);
  const [summary, setSummary] = useState({
    total_working_days: 0,
    wfo: 0,
    wfh: 0,
    leave: 0,
    holiday: 0,
    nsa_count: 0,
    on_call_count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedDate, setSelectedDate] = useState(todayDateStr);
  const [editStatus, setEditStatus] = useState('WFO');
  const [editTimeIn, setEditTimeIn] = useState('12:00');
  const [editTimeOut, setEditTimeOut] = useState('22:00');
  const [editNsa, setEditNsa] = useState(false);
  const [editOnCall, setEditOnCall] = useState(false);
  const [editNote, setEditNote] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState(null);

  const loadMonth = useCallback(async (targetMonth) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHistory(targetMonth);
      setRecords(data.records || []);
      setAvailableMonthsList(data.available_months || []);
      setSummary(
        data.summary || {
          total_working_days: 0,
          wfo: 0,
          wfh: 0,
          leave: 0,
          holiday: 0,
          nsa_count: 0,
          on_call_count: 0,
        }
      );
    } catch (err) {
      setError(err.message || 'Failed to load monthly attendance history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMonth(month);
  }, [month, loadMonth]);

  const monthChoices = useMemo(() => {
    const set = new Set([defaultMonth, month, ...availableMonthsList]);
    return Array.from(set).filter(Boolean).sort();
  }, [defaultMonth, month, availableMonthsList]);

  const recordMap = useMemo(() => {
    const map = {};
    for (const r of records) {
      map[r.date] = r;
    }
    return map;
  }, [records]);

  useEffect(() => {
    const existing = recordMap[selectedDate];
    setSaveMsg(null);
    if (existing) {
      setEditStatus(existing.status || '');
      setEditTimeIn(
        existing.check_in_time ? existing.check_in_time.slice(0, 5) : ''
      );
      setEditTimeOut(
        existing.check_out_time ? existing.check_out_time.slice(0, 5) : ''
      );
      setEditNsa(Boolean(existing.nsa));
      setEditOnCall(Boolean(existing.on_call));
      setEditNote(existing.notes || '');
      setEditRemarks(existing.remarks || '');
    } else {
      setEditStatus('WFO');
      setEditTimeIn(statusData?.settings?.window_start || '09:00');
      setEditTimeOut('');
      setEditNsa(false);
      setEditOnCall(false);
      setEditNote('');
      setEditRemarks('');
    }
  }, [selectedDate, recordMap, statusData]);

  const [yearNum, monthNum] = month.split('-').map(Number);
  const firstDayDow = new Date(yearNum, monthNum - 1, 1).getDay();
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

  const cells = [];
  for (let i = 0; i < firstDayDow; i += 1) {
    cells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${month}-${String(day).padStart(2, '0')}`;
    const dow = new Date(yearNum, monthNum - 1, day).getDay();
    const isWeekend = dow === 0 || dow === 6;
    const rec = recordMap[dateStr] || null;

    cells.push({
      day,
      dateStr,
      isWeekend,
      rec,
      isToday: dateStr === todayDateStr,
    });
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  const rows = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }

  const selectedRecord = recordMap[selectedDate] || null;

  async function handleSaveDay() {
    setSaving(true);
    setSaveMsg(null);
    try {
      await setDayAttendance(selectedDate, {
        status: editStatus || null,
        time: editTimeIn.trim() || null,
        check_out_time: editTimeOut.trim() || null,
        nsa: editNsa,
        on_call: editOnCall,
        notes: editNote.trim() || null,
        remarks: editRemarks.trim() || null,
      });
      setSaveMsg({
        type: 'success',
        text: `Saved ${selectedDate}.`,
      });
      await loadMonth(month);
      if (onRefreshStatus) await onRefreshStatus();
    } catch (err) {
      setSaveMsg({
        type: 'error',
        text: err.message || 'Failed to update date record.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleClearDay() {
    setSaving(true);
    setSaveMsg(null);
    try {
      await setDayAttendance(selectedDate, { status: null });
      setSaveMsg({
        type: 'success',
        text: `Cleared attendance record for ${selectedDate}.`,
      });
      await loadMonth(month);
      if (onRefreshStatus) await onRefreshStatus();
    } catch (err) {
      setSaveMsg({
        type: 'error',
        text: err.message || 'Failed to clear day.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={[styles.container, isDark && styles.containerDark]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {/* Month Switcher Header */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.monthHeaderTop}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={[styles.monthTitle, isDark && styles.textPrimaryDark]}>
              {formatMonthLabel(month)}
            </Text>
            <Text style={[styles.monthSub, isDark && styles.textSecondaryDark]}>
              Select a date to view or update WFO, WFH, Public Holiday, Leave,
              NSA, and On-Call details
            </Text>
          </View>

          <View style={styles.navGroup}>
            <TouchableOpacity
              style={[styles.navBtn, isDark && styles.navBtnDark]}
              onPress={() => setMonth(shiftMonth(month, -1))}
            >
              <Text
                style={[styles.navBtnText, isDark && styles.textPrimaryDark]}
              >
                Prev
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.navBtn, isDark && styles.navBtnDark]}
              onPress={() => setMonth(shiftMonth(month, 1))}
            >
              <Text
                style={[styles.navBtnText, isDark && styles.textPrimaryDark]}
              >
                Next
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 10 }}
          contentContainerStyle={{ gap: 6, alignItems: 'center' }}
        >
          {month !== defaultMonth && (
            <TouchableOpacity
              style={[styles.monthChip, isDark && styles.monthChipDark]}
              onPress={() => {
                setMonth(defaultMonth);
                setSelectedDate(todayDateStr);
              }}
            >
              <Text
                style={[
                  styles.monthChipText,
                  isDark && styles.textPrimaryDark,
                ]}
              >
                Current
              </Text>
            </TouchableOpacity>
          )}
          {monthChoices.map((mStr) => {
            const active = mStr === month;
            return (
              <TouchableOpacity
                key={mStr}
                style={[
                  styles.monthChip,
                  isDark && styles.monthChipDark,
                  active &&
                    (isDark
                      ? styles.monthChipActiveDark
                      : styles.monthChipActive),
                ]}
                onPress={() => setMonth(mStr)}
              >
                <Text
                  style={[
                    styles.monthChipText,
                    isDark && styles.textSecondaryDark,
                    active &&
                      (isDark
                        ? styles.monthChipTextActiveDark
                        : styles.monthChipTextActive),
                  ]}
                >
                  {formatMonthLabel(mStr)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Unified 6-Metric Summary Strip */}
      <View style={styles.statsGrid}>
        <View style={[styles.statCard, isDark && styles.cardDark]}>
          <Text style={[styles.statLabel, isDark && styles.textSecondaryDark]}>
            WORKING
          </Text>
          <Text style={[styles.statValue, isDark && styles.textPrimaryDark]}>
            {summary.total_working_days || 0}
          </Text>
        </View>
        <View style={[styles.statCard, isDark && styles.cardDark]}>
          <Text style={[styles.statLabel, isDark && styles.textSecondaryDark]}>
            WFO
          </Text>
          <Text
            style={[
              styles.statValue,
              { color: isDark ? '#60a5fa' : '#2563eb' },
            ]}
          >
            {summary.wfo || 0}
          </Text>
        </View>
        <View style={[styles.statCard, isDark && styles.cardDark]}>
          <Text style={[styles.statLabel, isDark && styles.textSecondaryDark]}>
            WFH
          </Text>
          <Text
            style={[
              styles.statValue,
              { color: isDark ? '#34d399' : '#059669' },
            ]}
          >
            {summary.wfh || 0}
          </Text>
        </View>
        <View style={[styles.statCard, isDark && styles.cardDark]}>
          <Text style={[styles.statLabel, isDark && styles.textSecondaryDark]}>
            HOLIDAY
          </Text>
          <Text
            style={[
              styles.statValue,
              { color: isDark ? '#a78bfa' : '#7c3aed' },
            ]}
          >
            {summary.holiday || 0}
          </Text>
        </View>
        <View style={[styles.statCard, isDark && styles.cardDark]}>
          <Text style={[styles.statLabel, isDark && styles.textSecondaryDark]}>
            LEAVE
          </Text>
          <Text
            style={[
              styles.statValue,
              { color: isDark ? '#fb7185' : '#e11d48' },
            ]}
          >
            {summary.leave || 0}
          </Text>
        </View>
        <View style={[styles.statCard, isDark && styles.cardDark]}>
          <Text style={[styles.statLabel, isDark && styles.textSecondaryDark]}>
            NSA / ON CALL
          </Text>
          <Text style={[styles.statValue, isDark && styles.textPrimaryDark]}>
            {summary.nsa_count || 0}
            <Text style={{ color: isDark ? '#52525b' : '#d4d4d8' }}> / </Text>
            <Text style={{ color: isDark ? '#fbbf24' : '#d97706' }}>
              {summary.on_call_count || 0}
            </Text>
          </Text>
        </View>
      </View>

      {error ? (
        <View
          style={[
            styles.feedbackBox,
            isDark ? styles.feedbackErrorDark : styles.feedbackError,
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              { color: isDark ? '#fda4af' : '#9f1239' },
            ]}
          >
            {error}
          </Text>
        </View>
      ) : null}

      {/* Calendar Grid Card */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.weekHeaderRow}>
          {WEEKDAYS.map((d) => (
            <Text
              key={d}
              style={[styles.weekHeaderText, isDark && styles.textSecondaryDark]}
            >
              {d}
            </Text>
          ))}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 28 }}>
            <ActivityIndicator color={isDark ? '#f4f4f5' : '#18181b'} />
          </View>
        ) : (
          rows.map((row, rIdx) => (
            <View key={`row-${rIdx}`} style={styles.weekRow}>
              {row.map((cell, cIdx) => {
                if (!cell) {
                  return (
                    <View
                      key={`empty-${rIdx}-${cIdx}`}
                      style={styles.dayCellEmpty}
                    />
                  );
                }

                const isSelected = cell.dateStr === selectedDate;
                let dotColor = null;
                let cellBg = cell.isWeekend
                  ? isDark
                    ? '#09090b'
                    : '#fafafa'
                  : isDark
                    ? '#27272a'
                    : '#f4f4f5';
                let cellBorder = 'transparent';
                let numColor = cell.isWeekend
                  ? isDark
                    ? '#52525b'
                    : '#a1a1aa'
                  : isDark
                    ? '#e4e4e7'
                    : '#27272a';

                if (cell.rec) {
                  if (cell.rec.status === 'WFO') {
                    dotColor = isDark ? '#60a5fa' : '#2563eb';
                    cellBg = isDark ? 'rgba(37,99,235,0.2)' : '#eff6ff';
                    cellBorder = isDark ? 'rgba(59,130,246,0.4)' : '#bfdbfe';
                    numColor = isDark ? '#bfdbfe' : '#1e3a8a';
                  } else if (cell.rec.status === 'WFH') {
                    dotColor = isDark ? '#34d399' : '#059669';
                    cellBg = isDark ? 'rgba(5,150,105,0.2)' : '#ecfdf5';
                    cellBorder = isDark ? 'rgba(16,185,129,0.4)' : '#a7f3d0';
                    numColor = isDark ? '#a7f3d0' : '#064e3b';
                  } else if (cell.rec.status === 'LEAVE') {
                    dotColor = isDark ? '#fb7185' : '#e11d48';
                    cellBg = isDark ? 'rgba(225,29,72,0.2)' : '#fff1f2';
                    cellBorder = isDark ? 'rgba(244,63,94,0.4)' : '#fecdd3';
                    numColor = isDark ? '#fecdd3' : '#881337';
                  } else if (cell.rec.status === 'HOLIDAY') {
                    dotColor = isDark ? '#a78bfa' : '#7c3aed';
                    cellBg = isDark ? 'rgba(124,58,237,0.2)' : '#f5f3ff';
                    cellBorder = isDark ? 'rgba(139,92,246,0.4)' : '#ddd6fe';
                    numColor = isDark ? '#ddd6fe' : '#4c1d95';
                  } else if (cell.rec.on_call || cell.rec.notes) {
                    cellBg = isDark ? 'rgba(217,119,6,0.2)' : '#fffbeb';
                    cellBorder = isDark ? 'rgba(245,158,11,0.4)' : '#fde68a';
                    numColor = isDark ? '#fde68a' : '#78350f';
                  }
                }

                return (
                  <TouchableOpacity
                    key={cell.dateStr}
                    style={[
                      styles.dayCell,
                      { backgroundColor: cellBg, borderColor: cellBorder },
                      isSelected && {
                        borderColor: isDark ? '#f4f4f5' : '#18181b',
                        borderWidth: 2,
                      },
                    ]}
                    onPress={() => setSelectedDate(cell.dateStr)}
                  >
                    <View style={styles.cellTopRow}>
                      <Text
                        style={[
                          styles.dayNumber,
                          { color: numColor },
                          cell.isToday && styles.dayNumberToday,
                        ]}
                      >
                        {cell.day}
                      </Text>
                      {Boolean(cell.rec?.on_call) && (
                        <View
                          style={[
                            styles.onCallDot,
                            { backgroundColor: '#f59e0b' },
                          ]}
                        />
                      )}
                    </View>
                    {dotColor ? (
                      <View
                        style={[styles.dot, { backgroundColor: dotColor }]}
                      />
                    ) : (
                      <View style={styles.dotPlaceholder} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))
        )}

        {/* Legend */}
        <View style={[styles.legendRow, isDark && styles.borderTopDark]}>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isDark ? '#60a5fa' : '#2563eb' },
              ]}
            />
            <Text style={[styles.legendText, isDark && styles.textSecondaryDark]}>
              WFO
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isDark ? '#34d399' : '#059669' },
              ]}
            />
            <Text style={[styles.legendText, isDark && styles.textSecondaryDark]}>
              WFH
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isDark ? '#a78bfa' : '#7c3aed' },
              ]}
            />
            <Text style={[styles.legendText, isDark && styles.textSecondaryDark]}>
              Public Holiday
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isDark ? '#fb7185' : '#e11d48' },
              ]}
            />
            <Text style={[styles.legendText, isDark && styles.textSecondaryDark]}>
              Leave
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: '#f59e0b' }]} />
            <Text style={[styles.legendText, isDark && styles.textSecondaryDark]}>
              On Call
            </Text>
          </View>
        </View>
      </View>

      {/* Selected Day Inspector & Full Editor Card */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <Text
          style={[styles.inspectorLabel, isDark && styles.textSecondaryDark]}
        >
          SELECTED DATE
        </Text>
        <Text style={[styles.inspectorDate, isDark && styles.textPrimaryDark]}>
          {formatDateReadable(selectedDate)}
        </Text>

        {selectedRecord ? (
          <View
            style={[
              styles.recordDetailBox,
              isDark && styles.recordDetailBoxDark,
            ]}
          >
            <View style={styles.detailRow}>
              <Text
                style={[styles.detailKey, isDark && styles.textSecondaryDark]}
              >
                Category
              </Text>
              <Text
                style={[styles.detailVal, isDark && styles.textPrimaryDark]}
              >
                {selectedRecord.status === 'HOLIDAY'
                  ? 'Public Holiday'
                  : selectedRecord.status || 'On-Call / Note'}
              </Text>
            </View>
            {(selectedRecord.check_in_time ||
              selectedRecord.check_out_time) && (
              <View style={styles.detailRow}>
                <Text
                  style={[styles.detailKey, isDark && styles.textSecondaryDark]}
                >
                  Login / Logout
                </Text>
                <Text
                  style={[styles.detailVal, isDark && styles.textPrimaryDark]}
                >
                  {formatTime24h(selectedRecord.check_in_time)} –{' '}
                  {formatTime24h(selectedRecord.check_out_time)}
                </Text>
              </View>
            )}
            <View style={styles.detailRow}>
              <Text
                style={[styles.detailKey, isDark && styles.textSecondaryDark]}
              >
                NSA / On Call
              </Text>
              <Text
                style={[styles.detailVal, isDark && styles.textPrimaryDark]}
              >
                {selectedRecord.nsa ? 'NSA' : 'No NSA'} ·{' '}
                {selectedRecord.on_call ? 'On Call' : 'No On Call'}
              </Text>
            </View>
            {selectedRecord.notes ? (
              <View style={styles.detailRow}>
                <Text
                  style={[styles.detailKey, isDark && styles.textSecondaryDark]}
                >
                  Notes
                </Text>
                <Text
                  style={[
                    styles.detailVal,
                    isDark && styles.textPrimaryDark,
                    { flex: 1, textAlign: 'right', marginLeft: 12 },
                  ]}
                >
                  {selectedRecord.notes}
                </Text>
              </View>
            ) : null}
            {selectedRecord.remarks ? (
              <View style={styles.detailRow}>
                <Text
                  style={[styles.detailKey, isDark && styles.textSecondaryDark]}
                >
                  Remarks
                </Text>
                <Text
                  style={[styles.detailVal, isDark && styles.textPrimaryDark]}
                >
                  {selectedRecord.remarks}
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View
            style={[
              styles.emptyRecordBox,
              isDark && styles.emptyRecordBoxDark,
            ]}
          >
            <Text
              style={[styles.noRecordText, isDark && styles.textSecondaryDark]}
            >
              No attendance logged for this date.
            </Text>
          </View>
        )}

        <Text
          style={[styles.formSectionLabel, isDark && styles.textPrimaryDark]}
        >
          Category
        </Text>

        {/* 5-Option Status Selector Grid */}
        <View style={styles.statusSelectorGrid}>
          {STATUS_OPTIONS.map((opt) => {
            const active = editStatus === opt.id;
            return (
              <TouchableOpacity
                key={opt.id || 'none'}
                style={[
                  styles.statusOptBtn,
                  isDark && styles.statusOptBtnDark,
                  opt.id === '' && { minWidth: '100%' },
                  active &&
                    (isDark
                      ? styles.statusOptBtnActiveDark
                      : styles.statusOptBtnActive),
                ]}
                onPress={() => setEditStatus(opt.id)}
              >
                <Text
                  style={[
                    styles.statusOptText,
                    isDark && styles.textSecondaryDark,
                    active &&
                      (isDark
                        ? styles.statusOptTextActiveDark
                        : styles.statusOptTextActive),
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.twoCol}>
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.inputLabel, isDark && styles.textSecondaryDark]}
            >
              Login Time (24h)
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={editTimeIn}
              onChangeText={setEditTimeIn}
              placeholder="12:00"
              placeholderTextColor="#71717a"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[styles.inputLabel, isDark && styles.textSecondaryDark]}
            >
              Logout Time (24h)
            </Text>
            <TextInput
              style={[styles.input, isDark && styles.inputDark]}
              value={editTimeOut}
              onChangeText={setEditTimeOut}
              placeholder="22:00"
              placeholderTextColor="#71717a"
            />
          </View>
        </View>

        <View style={styles.toggleRow}>
          <TouchableOpacity
            style={[
              styles.toggleChip,
              isDark && styles.statusOptBtnDark,
              editNsa &&
                (isDark
                  ? styles.statusOptBtnActiveDark
                  : styles.statusOptBtnActive),
            ]}
            onPress={() => setEditNsa((v) => !v)}
          >
            <Text
              style={[
                styles.statusOptText,
                isDark && styles.textSecondaryDark,
                editNsa &&
                  (isDark
                    ? styles.statusOptTextActiveDark
                    : styles.statusOptTextActive),
              ]}
            >
              NSA (Night Shift): {editNsa ? 'Yes' : 'No'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.toggleChip,
              isDark && styles.statusOptBtnDark,
              editOnCall &&
                (isDark
                  ? styles.statusOptBtnActiveDark
                  : styles.statusOptBtnActive),
            ]}
            onPress={() => setEditOnCall((v) => !v)}
          >
            <Text
              style={[
                styles.statusOptText,
                isDark && styles.textSecondaryDark,
                editOnCall &&
                  (isDark
                    ? styles.statusOptTextActiveDark
                    : styles.statusOptTextActive),
              ]}
            >
              ON Call: {editOnCall ? 'Yes' : 'No'}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.inputLabel, isDark && styles.textSecondaryDark]}>
          Description / Notes
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={editNote}
          onChangeText={setEditNote}
          placeholder={
            editStatus === 'HOLIDAY'
              ? 'e.g., Independence Day or PH work note'
              : 'e.g., CR implementation - CHG0095532'
          }
          placeholderTextColor="#71717a"
        />

        <Text style={[styles.inputLabel, isDark && styles.textSecondaryDark]}>
          Remarks (Optional)
        </Text>
        <TextInput
          style={[styles.input, isDark && styles.inputDark]}
          value={editRemarks}
          onChangeText={setEditRemarks}
          placeholder="e.g., rcvd"
          placeholderTextColor="#71717a"
        />

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.saveBtn, isDark && styles.saveBtnDark]}
            onPress={handleSaveDay}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator
                color={isDark ? '#09090b' : '#ffffff'}
                size="small"
              />
            ) : (
              <Text
                style={[styles.saveBtnText, isDark && styles.saveBtnTextDark]}
              >
                Save Day
              </Text>
            )}
          </TouchableOpacity>

          {selectedRecord ? (
            <TouchableOpacity
              style={[styles.clearBtn, isDark && styles.clearBtnDark]}
              onPress={handleClearDay}
              disabled={saving}
            >
              <Text
                style={[
                  styles.clearBtnText,
                  isDark && styles.textSecondaryDark,
                ]}
              >
                Clear
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {saveMsg && (
          <View
            style={[
              styles.feedbackBox,
              { marginTop: 10 },
              saveMsg.type === 'success'
                ? isDark
                  ? styles.feedbackSuccessDark
                  : styles.feedbackSuccess
                : isDark
                  ? styles.feedbackErrorDark
                  : styles.feedbackError,
            ]}
          >
            <Text
              style={[
                styles.feedbackText,
                saveMsg.type === 'success'
                  ? { color: isDark ? '#6ee7b7' : '#065f46' }
                  : { color: isDark ? '#fda4af' : '#9f1239' },
              ]}
            >
              {saveMsg.text}
            </Text>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
  },
  containerDark: {
    backgroundColor: '#09090b',
  },
  content: {
    padding: 14,
    paddingBottom: 32,
    gap: 12,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  cardDark: {
    backgroundColor: '#18181b',
    borderColor: '#27272a',
  },
  textPrimaryDark: {
    color: '#f4f4f5',
  },
  textSecondaryDark: {
    color: '#a1a1aa',
  },
  monthHeaderTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#18181b',
  },
  monthSub: {
    fontSize: 11,
    color: '#71717a',
    marginTop: 2,
  },
  navGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  navBtn: {
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 9,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fafafa',
  },
  navBtnDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#27272a',
  },
  navBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#27272a',
  },
  monthChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#fafafa',
  },
  monthChipDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#27272a',
  },
  monthChipActive: {
    backgroundColor: '#18181b',
    borderColor: '#18181b',
  },
  monthChipActiveDark: {
    backgroundColor: '#f4f4f5',
    borderColor: '#f4f4f5',
  },
  monthChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
  },
  monthChipTextActive: {
    color: '#ffffff',
  },
  monthChipTextActiveDark: {
    color: '#09090b',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statCard: {
    flex: 1,
    minWidth: '30%',
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  statLabel: {
    fontSize: 10,
    color: '#71717a',
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '600',
    color: '#18181b',
    marginTop: 2,
  },
  weekHeaderRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  weekHeaderText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '600',
    color: '#a1a1aa',
    textTransform: 'uppercase',
  },
  weekRow: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 4,
  },
  dayCellEmpty: {
    flex: 1,
    aspectRatio: 1,
  },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderWidth: 1,
  },
  cellTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayNumber: {
    fontSize: 11,
    fontWeight: '600',
  },
  dayNumberToday: {
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
  onCallDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  dotPlaceholder: {
    width: 6,
    height: 6,
  },
  legendRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f4f4f5',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
  },
  borderTopDark: {
    borderTopColor: '#27272a',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendText: {
    fontSize: 11,
    color: '#71717a',
  },
  inspectorLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#71717a',
    letterSpacing: 0.6,
  },
  inspectorDate: {
    fontSize: 14,
    fontWeight: '600',
    color: '#18181b',
    marginTop: 2,
  },
  recordDetailBox: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    padding: 10,
    marginTop: 10,
    gap: 6,
  },
  recordDetailBoxDark: {
    backgroundColor: '#09090b',
    borderColor: '#27272a',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  detailKey: {
    fontSize: 11,
    color: '#71717a',
  },
  detailVal: {
    fontSize: 11,
    fontWeight: '600',
    color: '#18181b',
  },
  emptyRecordBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#e4e4e7',
    alignItems: 'center',
  },
  emptyRecordBoxDark: {
    borderColor: '#27272a',
  },
  noRecordText: {
    fontSize: 11,
    color: '#a1a1aa',
  },
  formSectionLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#27272a',
    marginTop: 14,
    marginBottom: 8,
  },
  statusSelectorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  statusOptBtn: {
    minWidth: '47%',
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#ffffff',
    alignItems: 'center',
  },
  statusOptBtnDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#09090b',
  },
  statusOptBtnActive: {
    backgroundColor: '#18181b',
    borderColor: '#18181b',
  },
  statusOptBtnActiveDark: {
    backgroundColor: '#f4f4f5',
    borderColor: '#f4f4f5',
  },
  statusOptText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3f3f46',
  },
  statusOptTextActive: {
    color: '#ffffff',
  },
  statusOptTextActiveDark: {
    color: '#09090b',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  toggleChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#ffffff',
    alignItems: 'center',
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    color: '#18181b',
    marginBottom: 10,
  },
  inputDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
    color: '#f4f4f5',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  saveBtn: {
    flex: 1,
    backgroundColor: '#18181b',
    borderRadius: 6,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnDark: {
    backgroundColor: '#f4f4f5',
  },
  saveBtnText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  saveBtnTextDark: {
    color: '#09090b',
  },
  clearBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearBtnDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
  },
  clearBtnText: {
    color: '#52525b',
    fontSize: 12,
    fontWeight: '600',
  },
  feedbackBox: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
  },
  feedbackSuccessDark: {
    backgroundColor: 'rgba(6,78,59,0.35)',
    borderColor: 'rgba(16,185,129,0.45)',
  },
  feedbackError: {
    backgroundColor: '#fff1f2',
    borderColor: '#fecdd3',
  },
  feedbackErrorDark: {
    backgroundColor: 'rgba(136,19,55,0.3)',
    borderColor: 'rgba(244,63,94,0.45)',
  },
  feedbackText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

module.exports = HistoryScreen;

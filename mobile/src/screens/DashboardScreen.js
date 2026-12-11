const React = require('react');
const { useState, useEffect, useCallback, useMemo } = React;
const {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Linking,
  ActivityIndicator,
} = require('react-native');
const { WebView } = require('react-native-webview');
const {
  fetchHistory,
  importAttendanceFile,
  getExportExcelUrl,
  setDayAttendance,
  formatTime24h,
} = require('../api');

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const EDIT_STATUS_OPTIONS = [
  { id: 'WFO', label: 'WFO' },
  { id: 'WFH', label: 'WFH' },
  { id: 'HOLIDAY', label: 'PH' },
  { id: 'LEAVE', label: 'Leave' },
  { id: '', label: 'Note / On-Call' },
];

function shiftMonth(monthStr, delta) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthStr) {
  if (!monthStr) return '';
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function buildFilePickerHtml(isDark, importing) {
  const bg = isDark ? '#f4f4f5' : '#18181b';
  const fg = isDark ? '#09090b' : '#ffffff';
  const pageBg = isDark ? '#18181b' : '#ffffff';
  const label = importing
    ? 'Extracting Workbook...'
    : 'Choose .xlsx or .csv File';

  return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: ${pageBg};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    label {
      width: 100%;
      height: 36px;
      background: ${bg};
      color: ${fg};
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      user-select: none;
      opacity: ${importing ? '0.6' : '1'};
    }
    input[type="file"] { display: none; }
  </style>
</head>
<body>
  <label for="fileInput">${label}</label>
  <input
    id="fileInput"
    type="file"
    accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
    ${importing ? 'disabled' : ''}
  />
  <script>
    const input = document.getElementById('fileInput');
    input.addEventListener('change', function (e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'file',
            filename: file.name,
            contentBase64: String(reader.result || '')
          }));
        }
        input.value = '';
      };
      reader.onerror = function () {
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'error',
            message: 'Failed to read selected file'
          }));
        }
        input.value = '';
      };
      reader.readAsDataURL(file);
    });
  </script>
</body>
</html>`;
}

function StatusBadge({ status, isDark }) {
  if (!status) {
    return (
      <View
        style={[
          styles.badge,
          {
            backgroundColor: isDark ? '#27272a' : '#f4f4f5',
            borderColor: isDark ? '#3f3f46' : '#e4e4e7',
          },
        ]}
      >
        <Text
          style={[
            styles.badgeText,
            { color: isDark ? '#a1a1aa' : '#52525b' },
          ]}
        >
          —
        </Text>
      </View>
    );
  }

  let bg = isDark ? '#27272a' : '#f4f4f5';
  let fg = isDark ? '#a1a1aa' : '#3f3f46';
  let border = isDark ? '#3f3f46' : '#e4e4e7';
  let dot = isDark ? '#a1a1aa' : '#52525b';
  let label = status;

  if (status === 'WFO') {
    bg = isDark ? 'rgba(37,99,235,0.16)' : '#eff6ff';
    fg = isDark ? '#93c5fd' : '#1d4ed8';
    border = isDark ? 'rgba(59,130,246,0.35)' : '#bfdbfe';
    dot = isDark ? '#60a5fa' : '#2563eb';
  } else if (status === 'WFH') {
    bg = isDark ? 'rgba(5,150,105,0.16)' : '#ecfdf5';
    fg = isDark ? '#6ee7b7' : '#047857';
    border = isDark ? 'rgba(16,185,129,0.35)' : '#a7f3d0';
    dot = isDark ? '#34d399' : '#059669';
  } else if (status === 'LEAVE') {
    bg = isDark ? 'rgba(225,29,72,0.16)' : '#fff1f2';
    fg = isDark ? '#fda4af' : '#be123c';
    border = isDark ? 'rgba(244,63,94,0.35)' : '#fecdd3';
    dot = isDark ? '#fb7185' : '#e11d48';
    label = 'Leave';
  } else if (status === 'HOLIDAY') {
    bg = isDark ? 'rgba(124,58,237,0.18)' : '#f5f3ff';
    fg = isDark ? '#c4b5fd' : '#6d28d9';
    border = isDark ? 'rgba(139,92,246,0.38)' : '#ddd6fe';
    dot = isDark ? '#a78bfa' : '#7c3aed';
    label = 'PH';
  }

  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: border }]}>
      <View style={[styles.badgeDot, { backgroundColor: dot }]} />
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

function DashboardScreen({ statusData, onRefresh, theme = 'light' }) {
  const isDark = theme === 'dark';
  const todayDateStr =
    statusData?.today?.date || new Date().toISOString().slice(0, 10);
  const currentMonthStr = todayDateStr.slice(0, 7);

  const [month, setMonth] = useState(currentMonthStr);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [historyData, setHistoryData] = useState({
    summary: {
      calendar_days: 30,
      weekend_days: 8,
      weekdays: 22,
      total_working_days: 22,
      unmarked_working_days: 22,
      total: 0,
      wfo: 0,
      wfh: 0,
      leave: 0,
      holiday: 0,
      nsa_count: 0,
      on_call_count: 0,
      wfo_percent: 0,
      wfh_percent: 0,
      leave_percent: 0,
      holiday_percent: 0,
    },
    records: [],
    available_months: [],
    holidays_ref: [],
  });

  // Spreadsheet Import & Export state
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importMode, setImportMode] = useState('replace');
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState(null);
  const [exportScope, setExportScope] = useState('all');
  const [exporting, setExporting] = useState(false);

  // Table Filters & View Mode
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [viewMode, setViewMode] = useState('all_days'); // 'all_days' | 'logged_only'
  const [searchQuery, setSearchQuery] = useState('');
  const [sortDesc, setSortDesc] = useState(false);

  // Inline Row Editor state
  const [editingDate, setEditingDate] = useState(null);
  const [editForm, setEditForm] = useState({
    status: 'WFO',
    check_in_time: '12:00',
    check_out_time: '22:00',
    nsa: false,
    on_call: false,
    notes: '',
    remarks: '',
  });
  const [savingRow, setSavingRow] = useState(false);

  const loadData = useCallback(async (targetMonth) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHistory(targetMonth);
      setHistoryData(data);
    } catch (err) {
      setError(err.message || 'Failed to load monthly attendance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(month);
  }, [month, loadData]);

  const summary = historyData?.summary || {};
  const records = historyData?.records || [];
  const availableMonths = useMemo(() => {
    const set = new Set([
      currentMonthStr,
      month,
      ...(historyData?.available_months || statusData?.available_months || []),
    ]);
    return Array.from(set).filter(Boolean).sort();
  }, [
    currentMonthStr,
    month,
    historyData?.available_months,
    statusData?.available_months,
  ]);
  const holidaysRef =
    historyData?.holidays_ref || statusData?.holidays_ref || [];

  const workingDays = summary.total_working_days ?? 0;
  const wfo = summary.wfo || 0;
  const wfh = summary.wfh || 0;
  const leave = summary.leave || 0;
  const holiday = summary.holiday || 0;
  const nsaCount = summary.nsa_count || 0;
  const onCallCount = summary.on_call_count || 0;
  const unmarkedWorkingDays =
    summary.unmarked_working_days ?? Math.max(0, workingDays - wfo - wfh);

  const wfoPercent = summary.wfo_percent || 0;
  const wfhPercent = summary.wfh_percent || 0;
  const leavePercent =
    summary.leave_percent ??
    (workingDays > 0 ? Math.round((leave / workingDays) * 1000) / 10 : 0);
  const holidayPercent =
    summary.holiday_percent ??
    (workingDays > 0 ? Math.round((holiday / workingDays) * 1000) / 10 : 0);

  const recordByDate = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      map.set(r.date, r);
    }
    return map;
  }, [records]);

  const tableRows = useMemo(() => {
    const [yearNum, monthNum] = month.split('-').map(Number);
    const daysInMonth = new Date(yearNum, monthNum, 0).getDate();

    const baseRows = [];
    if (viewMode === 'all_days') {
      for (let d = 1; d <= daysInMonth; d += 1) {
        const dateStr = `${month}-${String(d).padStart(2, '0')}`;
        const dow = new Date(yearNum, monthNum - 1, d).getDay();
        const rec = recordByDate.get(dateStr);
        baseRows.push({
          date: dateStr,
          dayName: WEEKDAY_SHORT[dow],
          isWeekend: dow === 0 || dow === 6,
          status: rec?.status || null,
          check_in_time: rec?.check_in_time || null,
          check_out_time: rec?.check_out_time || null,
          nsa: Boolean(rec?.nsa),
          on_call: Boolean(rec?.on_call),
          notes: rec?.notes || '',
          remarks: rec?.remarks || '',
          hasRecord: Boolean(rec),
        });
      }
    } else {
      for (const r of records) {
        const [y, m, d] = r.date.split('-').map(Number);
        const dow = new Date(y, m - 1, d).getDay();
        baseRows.push({
          date: r.date,
          dayName: WEEKDAY_SHORT[dow],
          isWeekend: dow === 0 || dow === 6,
          status: r.status || null,
          check_in_time: r.check_in_time || null,
          check_out_time: r.check_out_time || null,
          nsa: Boolean(r.nsa),
          on_call: Boolean(r.on_call),
          notes: r.notes || '',
          remarks: r.remarks || '',
          hasRecord: true,
        });
      }
    }

    return baseRows
      .filter((row) => {
        if (statusFilter === 'WFO' && row.status !== 'WFO') return false;
        if (statusFilter === 'WFH' && row.status !== 'WFH') return false;
        if (statusFilter === 'HOLIDAY' && row.status !== 'HOLIDAY')
          return false;
        if (statusFilter === 'LEAVE' && row.status !== 'LEAVE') return false;
        if (statusFilter === 'ON_CALL' && !row.on_call) return false;
        if (statusFilter === 'NSA' && !row.nsa) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const matchDate = row.date.toLowerCase().includes(q);
          const matchDay = row.dayName.toLowerCase().includes(q);
          const matchStatus = (row.status || '').toLowerCase().includes(q);
          const matchNotes = (row.notes || '').toLowerCase().includes(q);
          const matchRemarks = (row.remarks || '').toLowerCase().includes(q);
          if (
            !matchDate &&
            !matchDay &&
            !matchStatus &&
            !matchNotes &&
            !matchRemarks
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) =>
        sortDesc ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
      );
  }, [
    month,
    viewMode,
    recordByDate,
    records,
    statusFilter,
    searchQuery,
    sortDesc,
  ]);

  async function handleWebViewFileMessage(event) {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      if (payload?.type === 'error') {
        setImportFeedback({
          type: 'error',
          text: payload.message || 'Failed to read selected file.',
        });
        return;
      }
      if (payload?.type !== 'file' || !payload.contentBase64) return;

      setImporting(true);
      setImportFeedback(null);

      const res = await importAttendanceFile({
        filename: payload.filename || 'spreadsheet.xlsx',
        contentBase64: payload.contentBase64,
        mode: importMode,
      });

      const targetMonth = res.latest_month || month;
      setImportFeedback({
        type: 'success',
        text: `Imported ${res.imported_records} records across ${
          res.months?.length || 1
        } month(s) and ${res.imported_holidays || 0} holiday references from ${
          payload.filename || 'spreadsheet'
        }.`,
      });

      if (targetMonth && targetMonth !== month) {
        setMonth(targetMonth);
      } else {
        await loadData(month);
      }
      if (onRefresh) await onRefresh();
    } catch (err) {
      setImportFeedback({
        type: 'error',
        text: err.message || 'Failed to import spreadsheet.',
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleExportExcel() {
    setExporting(true);
    setError(null);
    try {
      const url = await getExportExcelUrl(
        exportScope === 'month' ? { month } : {}
      );
      await Linking.openURL(url);
    } catch (err) {
      setError(err.message || 'Failed to export Excel workbook.');
    } finally {
      setExporting(false);
    }
  }

  function startEditingRow(row) {
    const defaultStatus = row.status || (row.hasRecord ? '' : 'WFO');
    const isShift = defaultStatus === 'WFO' || defaultStatus === 'WFH';
    setEditingDate(row.date);
    setEditForm({
      status: defaultStatus,
      check_in_time: row.check_in_time
        ? row.check_in_time.slice(0, 5)
        : isShift
          ? '12:00'
          : '',
      check_out_time: row.check_out_time
        ? row.check_out_time.slice(0, 5)
        : isShift
          ? '22:00'
          : '',
      nsa: Boolean(row.nsa),
      on_call: Boolean(row.on_call),
      notes: row.notes || '',
      remarks: row.remarks || '',
    });
  }

  async function handleSaveRow(dateStr) {
    setSavingRow(true);
    setError(null);
    try {
      await setDayAttendance(dateStr, {
        status: editForm.status || null,
        time: editForm.check_in_time.trim() || null,
        check_out_time: editForm.check_out_time.trim() || null,
        nsa: editForm.nsa,
        on_call: editForm.on_call,
        notes: editForm.notes.trim() || null,
        remarks: editForm.remarks.trim() || null,
      });
      setEditingDate(null);
      await loadData(month);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err.message || 'Failed to save attendance record.');
    } finally {
      setSavingRow(false);
    }
  }

  async function handleClearRow(dateStr) {
    setSavingRow(true);
    setError(null);
    try {
      await setDayAttendance(dateStr, { status: null });
      setEditingDate(null);
      await loadData(month);
      if (onRefresh) await onRefresh();
    } catch (err) {
      setError(err.message || 'Failed to clear attendance record.');
    } finally {
      setSavingRow(false);
    }
  }

  const filePickerHtml = useMemo(
    () => buildFilePickerHtml(isDark, importing),
    [isDark, importing]
  );

  return (
    <ScrollView
      style={[styles.container, isDark && styles.containerDark]}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={() => loadData(month)} />
      }
      keyboardShouldPersistTaps="handled"
    >
      {/* Top Bar: Period Navigation & Spreadsheet Import / Export */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, isDark && styles.textPrimaryDark]}>
              {formatMonthLabel(month)}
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
            <TouchableOpacity
              style={[styles.navBtn, isDark && styles.navBtnDark]}
              onPress={() => loadData(month)}
            >
              <Text
                style={[styles.navBtnText, isDark && styles.textPrimaryDark]}
              >
                Refresh
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Available Month Pills + Jump to Current */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 10 }}
          contentContainerStyle={{ gap: 6, alignItems: 'center' }}
        >
          {month !== currentMonthStr && (
            <TouchableOpacity
              style={[styles.filterChip, isDark && styles.filterChipDark]}
              onPress={() => setMonth(currentMonthStr)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  isDark && styles.textPrimaryDark,
                ]}
              >
                Jump to Current
              </Text>
            </TouchableOpacity>
          )}
          {availableMonths.map((m) => {
            const active = m === month;
            return (
              <TouchableOpacity
                key={m}
                style={[
                  styles.filterChip,
                  isDark && styles.filterChipDark,
                  active &&
                    (isDark
                      ? styles.filterChipActiveDark
                      : styles.filterChipActive),
                ]}
                onPress={() => setMonth(m)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isDark && styles.textSecondaryDark,
                    active &&
                      (isDark
                        ? styles.filterChipTextActiveDark
                        : styles.filterChipTextActive),
                  ]}
                >
                  {formatMonthLabel(m)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Import / Export Actions Row */}
        <View
          style={[
            styles.toolbarRow,
            isDark && styles.toolbarRowDark,
          ]}
        >
          <TouchableOpacity
            style={[
              styles.actionBtn,
              isDark && styles.actionBtnDark,
              showImportPanel &&
                (isDark
                  ? styles.actionBtnActiveDark
                  : styles.actionBtnActive),
            ]}
            onPress={() => setShowImportPanel((v) => !v)}
          >
            <Text
              style={[
                styles.actionBtnText,
                isDark && styles.textPrimaryDark,
                showImportPanel &&
                  (isDark
                    ? styles.actionBtnTextActiveDark
                    : styles.actionBtnTextActive),
              ]}
            >
              Import Sheet (.xlsx / .csv)
            </Text>
          </TouchableOpacity>

          <View style={styles.exportGroup}>
            <TouchableOpacity
              style={[styles.scopeBtn, isDark && styles.actionBtnDark]}
              onPress={() =>
                setExportScope((s) => (s === 'all' ? 'month' : 'all'))
              }
            >
              <Text
                style={[
                  styles.scopeBtnText,
                  isDark && styles.textSecondaryDark,
                ]}
              >
                {exportScope === 'all' ? 'All Months' : `${month} Only`}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, isDark && styles.actionBtnDark]}
              onPress={handleExportExcel}
              disabled={exporting}
            >
              <Text
                style={[styles.actionBtnText, isDark && styles.textPrimaryDark]}
              >
                {exporting ? 'Exporting...' : 'Download .xlsx'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Spreadsheet Import Panel */}
      {showImportPanel && (
        <View style={[styles.card, isDark && styles.cardDark, { gap: 10 }]}>
          <View style={styles.headerTopRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text
                style={[styles.cardTitle, isDark && styles.textPrimaryDark]}
              >
                Import Attendance Workbook (.xlsx or .csv)
              </Text>
              <Text
                style={[styles.cardSub, isDark && styles.textSecondaryDark]}
              >
                Automatically scrapes multi-sheet workbooks, Holiday Reference
                tables, Monthly Off-Dates, Daily Login/Logout times,
                WFO/WFH/Leave/PH statuses, NSA, On-Call counts, and CR notes.
              </Text>
            </View>
            <TouchableOpacity onPress={() => setShowImportPanel(false)}>
              <Text
                style={[
                  styles.closeText,
                  isDark && styles.textSecondaryDark,
                ]}
              >
                Close
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.filterGroup}>
            {[
              { id: 'replace', label: 'Replace existing records' },
              { id: 'merge', label: 'Merge with existing records' },
            ].map((opt) => {
              const active = importMode === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[
                    styles.filterChip,
                    isDark && styles.filterChipDark,
                    active &&
                      (isDark
                        ? styles.filterChipActiveDark
                        : styles.filterChipActive),
                  ]}
                  onPress={() => setImportMode(opt.id)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      isDark && styles.textSecondaryDark,
                      active &&
                        (isDark
                          ? styles.filterChipTextActiveDark
                          : styles.filterChipTextActive),
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.filePickerWrap}>
            <WebView
              originWhitelist={['*']}
              source={{ html: filePickerHtml }}
              onMessage={handleWebViewFileMessage}
              scrollEnabled={false}
              style={styles.filePickerWebView}
            />
          </View>

          {importFeedback && (
            <View
              style={[
                styles.feedbackBox,
                importFeedback.type === 'success'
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
                  importFeedback.type === 'success'
                    ? { color: isDark ? '#6ee7b7' : '#065f46' }
                    : { color: isDark ? '#fda4af' : '#9f1239' },
                ]}
              >
                {importFeedback.text}
              </Text>
            </View>
          )}
        </View>
      )}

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

      {/* Unified 7-Metric Grid */}
      <View style={styles.metricsGrid}>
        <View
          style={[
            styles.metricCard,
            styles.metricCardWide,
            isDark && styles.cardDark,
          ]}
        >
          <Text style={[styles.metricLabel, isDark && styles.textSecondaryDark]}>
            WORKING DAYS
          </Text>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {workingDays}{' '}
            <Text style={styles.metricUnit}>
              of {summary.calendar_days || 30} cal days
            </Text>
          </Text>
        </View>

        <View style={[styles.metricCard, isDark && styles.cardDark]}>
          <View style={styles.metricRowBetween}>
            <Text
              style={[styles.metricLabel, isDark && styles.textSecondaryDark]}
            >
              WFO (RGA)
            </Text>
            <Text
              style={[
                styles.pctInline,
                { color: isDark ? '#60a5fa' : '#2563eb' },
              ]}
            >
              {wfoPercent}%
            </Text>
          </View>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {wfo}
          </Text>
          <Text style={[styles.metricSub, isDark && styles.textSecondaryDark]}>
            Office days
          </Text>
        </View>

        <View style={[styles.metricCard, isDark && styles.cardDark]}>
          <View style={styles.metricRowBetween}>
            <Text
              style={[styles.metricLabel, isDark && styles.textSecondaryDark]}
            >
              WFH (REMOTE)
            </Text>
            <Text
              style={[
                styles.pctInline,
                { color: isDark ? '#34d399' : '#059669' },
              ]}
            >
              {wfhPercent}%
            </Text>
          </View>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {wfh}
          </Text>
          <Text style={[styles.metricSub, isDark && styles.textSecondaryDark]}>
            Remote days
          </Text>
        </View>

        <View style={[styles.metricCard, isDark && styles.cardDark]}>
          <View style={styles.metricRowBetween}>
            <Text
              style={[styles.metricLabel, isDark && styles.textSecondaryDark]}
            >
              PUBLIC HOLIDAY
            </Text>
            <Text
              style={[
                styles.pctInline,
                { color: isDark ? '#a78bfa' : '#7c3aed' },
              ]}
            >
              {holidayPercent}%
            </Text>
          </View>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {holiday}
          </Text>
          <Text style={[styles.metricSub, isDark && styles.textSecondaryDark]}>
            Excluded from working
          </Text>
        </View>

        <View style={[styles.metricCard, isDark && styles.cardDark]}>
          <View style={styles.metricRowBetween}>
            <Text
              style={[styles.metricLabel, isDark && styles.textSecondaryDark]}
            >
              LEAVE
            </Text>
            <Text
              style={[
                styles.pctInline,
                { color: isDark ? '#fb7185' : '#e11d48' },
              ]}
            >
              {leavePercent}%
            </Text>
          </View>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {leave}
          </Text>
          <Text style={[styles.metricSub, isDark && styles.textSecondaryDark]}>
            Excluded from working
          </Text>
        </View>

        <View style={[styles.metricCard, isDark && styles.cardDark]}>
          <Text style={[styles.metricLabel, isDark && styles.textSecondaryDark]}>
            NSA
          </Text>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {nsaCount}
          </Text>
          <Text style={[styles.metricSub, isDark && styles.textSecondaryDark]}>
            Night shift allowance
          </Text>
        </View>

        <View style={[styles.metricCard, isDark && styles.cardDark]}>
          <Text style={[styles.metricLabel, isDark && styles.textSecondaryDark]}>
            ON CALL
          </Text>
          <Text style={[styles.metricVal, isDark && styles.textPrimaryDark]}>
            {onCallCount}
          </Text>
          <Text style={[styles.metricSub, isDark && styles.textSecondaryDark]}>
            Logged on-call shifts
          </Text>
        </View>
      </View>

      {/* Monthly Attendance Summary Ledger */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.logHeaderRow}>
          <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
            Monthly Attendance Summary
          </Text>
          <Text style={[styles.cardSub, isDark && styles.textSecondaryDark]}>
            No of Working Days:{' '}
            <Text style={{ fontWeight: '700', color: isDark ? '#f4f4f5' : '#18181b' }}>
              {workingDays}
            </Text>
          </Text>
        </View>

        <View style={[styles.barTrack, isDark && styles.barTrackDark]}>
          {wfo > 0 && (
            <View
              style={[
                styles.barSlice,
                {
                  width: `${Math.min(100, wfoPercent)}%`,
                  backgroundColor: isDark ? '#3b82f6' : '#2563eb',
                },
              ]}
            />
          )}
          {wfh > 0 && (
            <View
              style={[
                styles.barSlice,
                {
                  width: `${Math.min(100, wfhPercent)}%`,
                  backgroundColor: isDark ? '#10b981' : '#059669',
                },
              ]}
            />
          )}
        </View>

        <View style={styles.formulaRows}>
          {[
            {
              label: 'WFO (RGA)',
              color: isDark ? '#60a5fa' : '#2563eb',
              days: wfo,
              pct: `${wfoPercent}%`,
            },
            {
              label: 'WFH (Remote)',
              color: isDark ? '#34d399' : '#059669',
              days: wfh,
              pct: `${wfhPercent}%`,
            },
            {
              label: 'Public Holiday',
              color: isDark ? '#a78bfa' : '#7c3aed',
              days: holiday,
              pct: `${holidayPercent}%`,
            },
            {
              label: 'Leave',
              color: isDark ? '#fb7185' : '#e11d48',
              days: leave,
              pct: `${leavePercent}%`,
            },
          ].map((row) => (
            <View
              key={row.label}
              style={[styles.formulaRow, isDark && styles.formulaRowDark]}
            >
              <View style={styles.dotLabelRow}>
                <View style={[styles.legendDot, { backgroundColor: row.color }]} />
                <Text
                  style={[styles.formulaKey, isDark && styles.textPrimaryDark]}
                >
                  {row.label}
                </Text>
              </View>
              <Text
                style={[styles.formulaVal, isDark && styles.textPrimaryDark]}
              >
                {row.days}d ({row.pct})
              </Text>
            </View>
          ))}

          {unmarkedWorkingDays > 0 && (
            <View
              style={[
                styles.formulaRow,
                isDark && styles.formulaRowDark,
                { borderBottomWidth: 0 },
              ]}
            >
              <View style={styles.dotLabelRow}>
                <View
                  style={[
                    styles.legendDot,
                    { backgroundColor: isDark ? '#52525b' : '#d4d4d8' },
                  ]}
                />
                <Text
                  style={[
                    styles.formulaKey,
                    isDark && styles.textSecondaryDark,
                  ]}
                >
                  Remaining / Unmarked Working Days
                </Text>
              </View>
              <Text
                style={[
                  styles.formulaVal,
                  isDark && styles.textSecondaryDark,
                ]}
              >
                {unmarkedWorkingDays}d (
                {workingDays > 0
                  ? Math.round((unmarkedWorkingDays / workingDays) * 1000) / 10
                  : 0}
                %)
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Working Days Derivation & Holiday Reference */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
          Working Days Derivation
        </Text>

        <View style={[styles.formulaRows, { marginTop: 8 }]}>
          <View style={[styles.formulaRow, isDark && styles.formulaRowDark]}>
            <Text style={[styles.formulaKey, isDark && styles.textSecondaryDark]}>
              Calendar Days
            </Text>
            <Text style={[styles.formulaVal, isDark && styles.textPrimaryDark]}>
              {summary.calendar_days || 0}
            </Text>
          </View>
          <View style={[styles.formulaRow, isDark && styles.formulaRowDark]}>
            <Text style={[styles.formulaKey, isDark && styles.textSecondaryDark]}>
              Less Weekends (Sat & Sun)
            </Text>
            <Text
              style={[styles.formulaVal, isDark && styles.textSecondaryDark]}
            >
              -{summary.weekend_days || 0}
            </Text>
          </View>
          <View style={[styles.formulaRow, isDark && styles.formulaRowDark]}>
            <Text style={[styles.formulaKey, isDark && styles.textSecondaryDark]}>
              Less Public Holidays & Leaves
            </Text>
            <Text
              style={[styles.formulaVal, isDark && styles.textSecondaryDark]}
            >
              -{(summary.weekdays || 0) - workingDays}
            </Text>
          </View>
          <View
            style={[
              styles.formulaRow,
              styles.formulaTotalRow,
              isDark && styles.formulaTotalRowDark,
            ]}
          >
            <Text
              style={[
                styles.formulaTotalKey,
                isDark && styles.formulaTotalKeyDark,
              ]}
            >
              Total Working Days
            </Text>
            <Text
              style={[
                styles.formulaTotalVal,
                isDark && styles.formulaTotalKeyDark,
              ]}
            >
              {workingDays} days
            </Text>
          </View>
        </View>

        {holidaysRef.length > 0 && (
          <View
            style={[
              styles.holidayRefSection,
              isDark && styles.toolbarRowDark,
            ]}
          >
            <Text
              style={[
                styles.sectionHeaderLabel,
                isDark && styles.textSecondaryDark,
              ]}
            >
              IMPORTED HOLIDAY REFERENCE ({holidaysRef.length})
            </Text>
            <View style={{ marginTop: 6, gap: 4 }}>
              {holidaysRef.map((h) => (
                <View
                  key={h.date}
                  style={[styles.formulaRow, isDark && styles.formulaRowDark]}
                >
                  <Text
                    style={[styles.formulaKey, isDark && styles.textPrimaryDark]}
                  >
                    {h.name}
                  </Text>
                  <Text
                    style={[
                      styles.monoMeta,
                      isDark && styles.textSecondaryDark,
                    ]}
                  >
                    {h.date.slice(5)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>

      {/* Daily Attendance Sheet with Inline Editing */}
      <View style={[styles.card, isDark && styles.cardDark]}>
        <View style={styles.logHeaderRow}>
          <Text style={[styles.cardTitle, isDark && styles.textPrimaryDark]}>
            Monthly Attendance Sheet
          </Text>

          <View style={styles.navGroup}>
            <TouchableOpacity
              style={[styles.sortBtn, isDark && styles.navBtnDark]}
              onPress={() => setSortDesc((v) => !v)}
            >
              <Text
                style={[styles.sortBtnText, isDark && styles.textPrimaryDark]}
              >
                {sortDesc ? 'Newest' : '1 -> 31'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Full Month vs Logged View Mode Toggle */}
        <View
          style={[
            styles.segmentedWrap,
            isDark && styles.segmentedWrapDark,
          ]}
        >
          <TouchableOpacity
            style={[
              styles.segmentedBtn,
              viewMode === 'all_days' &&
                (isDark
                  ? styles.segmentedBtnActiveDark
                  : styles.segmentedBtnActive),
            ]}
            onPress={() => setViewMode('all_days')}
          >
            <Text
              style={[
                styles.segmentedText,
                isDark && styles.textSecondaryDark,
                viewMode === 'all_days' &&
                  (isDark
                    ? styles.textPrimaryDark
                    : { color: '#18181b', fontWeight: '600' }),
              ]}
            >
              Full Month
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.segmentedBtn,
              viewMode === 'logged_only' &&
                (isDark
                  ? styles.segmentedBtnActiveDark
                  : styles.segmentedBtnActive),
            ]}
            onPress={() => setViewMode('logged_only')}
          >
            <Text
              style={[
                styles.segmentedText,
                isDark && styles.textSecondaryDark,
                viewMode === 'logged_only' &&
                  (isDark
                    ? styles.textPrimaryDark
                    : { color: '#18181b', fontWeight: '600' }),
              ]}
            >
              Logged ({records.length})
            </Text>
          </TouchableOpacity>
        </View>

        <TextInput
          style={[styles.searchInput, isDark && styles.searchInputDark]}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Filter date, CR, notes..."
          placeholderTextColor="#71717a"
        />

        {/* Status Filter Pills (All, WFO, WFH, PH, Leave, On Call, NSA) */}
        <View style={styles.filterGroup}>
          {[
            { id: 'ALL', label: 'All' },
            { id: 'WFO', label: 'WFO' },
            { id: 'WFH', label: 'WFH' },
            { id: 'HOLIDAY', label: 'PH' },
            { id: 'LEAVE', label: 'Leave' },
            { id: 'ON_CALL', label: 'On Call' },
            { id: 'NSA', label: 'NSA' },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[
                  styles.filterChip,
                  isDark && styles.filterChipDark,
                  active &&
                    (isDark
                      ? styles.filterChipActiveDark
                      : styles.filterChipActive),
                ]}
                onPress={() => setStatusFilter(tab.id)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    isDark && styles.textSecondaryDark,
                    active &&
                      (isDark
                        ? styles.filterChipTextActiveDark
                        : styles.filterChipTextActive),
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {tableRows.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, isDark && styles.textSecondaryDark]}>
              No matching rows for this filter.
            </Text>
          </View>
        ) : (
          tableRows.map((row, idx) => {
            const isEditing = editingDate === row.date;

            if (isEditing) {
              return (
                <View
                  key={row.date}
                  style={[
                    styles.editRowCard,
                    isDark && styles.editRowCardDark,
                    idx > 0 &&
                      (isDark
                        ? styles.recentRowBorderDark
                        : styles.recentRowBorder),
                  ]}
                >
                  <View style={styles.logHeaderRow}>
                    <Text
                      style={[
                        styles.recentDate,
                        isDark && styles.textPrimaryDark,
                      ]}
                    >
                      {row.date} ({row.dayName})
                    </Text>
                    <TouchableOpacity onPress={() => setEditingDate(null)}>
                      <Text
                        style={[
                          styles.closeText,
                          isDark && styles.textSecondaryDark,
                        ]}
                      >
                        Cancel
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.filterGroup}>
                    {EDIT_STATUS_OPTIONS.map((opt) => {
                      const active = editForm.status === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id || 'none'}
                          style={[
                            styles.filterChip,
                            isDark && styles.filterChipDark,
                            active &&
                              (isDark
                                ? styles.filterChipActiveDark
                                : styles.filterChipActive),
                          ]}
                          onPress={() =>
                            setEditForm((f) => ({ ...f, status: opt.id }))
                          }
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              isDark && styles.textSecondaryDark,
                              active &&
                                (isDark
                                  ? styles.filterChipTextActiveDark
                                  : styles.filterChipTextActive),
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
                        style={[
                          styles.inlineLabel,
                          isDark && styles.textSecondaryDark,
                        ]}
                      >
                        Login (24h)
                      </Text>
                      <TextInput
                        style={[
                          styles.inlineInput,
                          isDark && styles.searchInputDark,
                        ]}
                        value={editForm.check_in_time}
                        onChangeText={(t) =>
                          setEditForm((f) => ({ ...f, check_in_time: t }))
                        }
                        placeholder="12:00"
                        placeholderTextColor="#71717a"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.inlineLabel,
                          isDark && styles.textSecondaryDark,
                        ]}
                      >
                        Logout (24h)
                      </Text>
                      <TextInput
                        style={[
                          styles.inlineInput,
                          isDark && styles.searchInputDark,
                        ]}
                        value={editForm.check_out_time}
                        onChangeText={(t) =>
                          setEditForm((f) => ({ ...f, check_out_time: t }))
                        }
                        placeholder="22:00"
                        placeholderTextColor="#71717a"
                      />
                    </View>
                  </View>

                  <View style={styles.filterGroup}>
                    <TouchableOpacity
                      style={[
                        styles.filterChip,
                        isDark && styles.filterChipDark,
                        editForm.nsa &&
                          (isDark
                            ? styles.filterChipActiveDark
                            : styles.filterChipActive),
                      ]}
                      onPress={() =>
                        setEditForm((f) => ({ ...f, nsa: !f.nsa }))
                      }
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          isDark && styles.textSecondaryDark,
                          editForm.nsa &&
                            (isDark
                              ? styles.filterChipTextActiveDark
                              : styles.filterChipTextActive),
                        ]}
                      >
                        NSA: {editForm.nsa ? 'Yes' : 'No'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.filterChip,
                        isDark && styles.filterChipDark,
                        editForm.on_call &&
                          (isDark
                            ? styles.filterChipActiveDark
                            : styles.filterChipActive),
                      ]}
                      onPress={() =>
                        setEditForm((f) => ({ ...f, on_call: !f.on_call }))
                      }
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          isDark && styles.textSecondaryDark,
                          editForm.on_call &&
                            (isDark
                              ? styles.filterChipTextActiveDark
                              : styles.filterChipTextActive),
                        ]}
                      >
                        ON Call: {editForm.on_call ? 'Yes' : 'No'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TextInput
                    style={[
                      styles.inlineInput,
                      isDark && styles.searchInputDark,
                      { marginBottom: 6 },
                    ]}
                    value={editForm.notes}
                    onChangeText={(t) =>
                      setEditForm((f) => ({ ...f, notes: t }))
                    }
                    placeholder="Description / Notes (CR / Holiday)"
                    placeholderTextColor="#71717a"
                  />

                  <TextInput
                    style={[
                      styles.inlineInput,
                      isDark && styles.searchInputDark,
                      { marginBottom: 8 },
                    ]}
                    value={editForm.remarks}
                    onChangeText={(t) =>
                      setEditForm((f) => ({ ...f, remarks: t }))
                    }
                    placeholder="Remarks (e.g., rcvd)"
                    placeholderTextColor="#71717a"
                  />

                  <View style={styles.twoCol}>
                    <TouchableOpacity
                      style={[
                        styles.saveInlineBtn,
                        isDark && styles.saveInlineBtnDark,
                      ]}
                      disabled={savingRow}
                      onPress={() => handleSaveRow(row.date)}
                    >
                      {savingRow ? (
                        <ActivityIndicator
                          size="small"
                          color={isDark ? '#09090b' : '#ffffff'}
                        />
                      ) : (
                        <Text
                          style={[
                            styles.saveInlineBtnText,
                            isDark && styles.actionBtnTextActiveDark,
                          ]}
                        >
                          Save Row
                        </Text>
                      )}
                    </TouchableOpacity>

                    {row.hasRecord && (
                      <TouchableOpacity
                        style={[
                          styles.clearInlineBtn,
                          isDark && styles.clearInlineBtnDark,
                        ]}
                        disabled={savingRow}
                        onPress={() => handleClearRow(row.date)}
                      >
                        <Text
                          style={[
                            styles.clearInlineBtnText,
                            { color: isDark ? '#fda4af' : '#be123c' },
                          ]}
                        >
                          Clear
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            }

            return (
              <View
                key={row.date}
                style={[
                  styles.recentRow,
                  row.isWeekend &&
                    (isDark
                      ? styles.weekendRowDark
                      : styles.weekendRow),
                  idx > 0 &&
                    (isDark
                      ? styles.recentRowBorderDark
                      : styles.recentRowBorder),
                ]}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={styles.rowTopLine}>
                    <Text
                      style={[
                        styles.recentDate,
                        isDark && styles.textPrimaryDark,
                        row.isWeekend && !row.hasRecord && { color: '#71717a' },
                      ]}
                    >
                      {row.date}
                    </Text>
                    <Text
                      style={[
                        styles.dayTag,
                        isDark && styles.textSecondaryDark,
                      ]}
                    >
                      {row.dayName}
                    </Text>
                    {row.nsa && (
                      <View
                        style={[
                          styles.miniPill,
                          isDark && styles.miniPillDark,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniPillText,
                            isDark && styles.textPrimaryDark,
                          ]}
                        >
                          NSA
                        </Text>
                      </View>
                    )}
                    {row.on_call && (
                      <View
                        style={[
                          styles.miniPillAmber,
                          isDark && styles.miniPillAmberDark,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniPillAmberText,
                            isDark && { color: '#fcd34d' },
                          ]}
                        >
                          On Call
                        </Text>
                      </View>
                    )}
                  </View>

                  {(row.check_in_time || row.check_out_time) && (
                    <Text
                      style={[
                        styles.recentMeta,
                        isDark && styles.textSecondaryDark,
                      ]}
                    >
                      {formatTime24h(row.check_in_time)} –{' '}
                      {formatTime24h(row.check_out_time)}
                    </Text>
                  )}

                  {(row.notes || row.remarks) && (
                    <Text
                      style={[
                        styles.recentNotes,
                        isDark && styles.textSecondaryDark,
                      ]}
                      numberOfLines={2}
                    >
                      {row.notes || ''}
                      {row.remarks ? ` [${row.remarks}]` : ''}
                    </Text>
                  )}
                </View>

                <View style={styles.rowRightCol}>
                  {row.status ? (
                    <StatusBadge status={row.status} isDark={isDark} />
                  ) : row.isWeekend ? (
                    <Text style={styles.weekendLabel}>Weekend</Text>
                  ) : (
                    <Text style={styles.weekendLabel}>—</Text>
                  )}

                  <TouchableOpacity
                    style={[styles.editPill, isDark && styles.navBtnDark]}
                    onPress={() => startEditingRow(row)}
                  >
                    <Text
                      style={[
                        styles.editPillText,
                        isDark && styles.textSecondaryDark,
                      ]}
                    >
                      Edit
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })
        )}

        {/* Monthly Totals Footer */}
        <View
          style={[
            styles.totalsFooter,
            isDark && styles.totalsFooterDark,
          ]}
        >
          <Text style={[styles.totalsLabel, isDark && styles.textPrimaryDark]}>
            Monthly Totals ({formatMonthLabel(month)})
          </Text>
          <Text style={[styles.totalsVal, isDark && styles.textPrimaryDark]}>
            NSA: {nsaCount}  |  ON Call: {onCallCount}
          </Text>
        </View>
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
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#18181b',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#18181b',
  },
  cardSub: {
    fontSize: 11,
    color: '#71717a',
    marginTop: 2,
  },
  closeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#71717a',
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
  toolbarRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f4f4f5',
    gap: 8,
  },
  toolbarRowDark: {
    borderTopColor: '#27272a',
  },
  actionBtn: {
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#ffffff',
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#09090b',
  },
  actionBtnActive: {
    backgroundColor: '#18181b',
    borderColor: '#18181b',
  },
  actionBtnActiveDark: {
    backgroundColor: '#f4f4f5',
    borderColor: '#f4f4f5',
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#27272a',
  },
  actionBtnTextActive: {
    color: '#ffffff',
  },
  actionBtnTextActiveDark: {
    color: '#09090b',
  },
  exportGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  scopeBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#fafafa',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
  },
  filePickerWrap: {
    height: 40,
    overflow: 'hidden',
    borderRadius: 6,
  },
  filePickerWebView: {
    flex: 1,
    backgroundColor: 'transparent',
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
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricCard: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: '#ffffff',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  metricCardWide: {
    minWidth: '100%',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#71717a',
    letterSpacing: 0.5,
  },
  metricRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  metricVal: {
    fontSize: 22,
    fontWeight: '600',
    color: '#18181b',
    marginTop: 4,
  },
  metricUnit: {
    fontSize: 11,
    fontWeight: '400',
    color: '#71717a',
  },
  metricSub: {
    fontSize: 10,
    color: '#71717a',
    marginTop: 2,
  },
  pctInline: {
    fontSize: 11,
    fontWeight: '600',
  },
  sectionHeaderLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#71717a',
    letterSpacing: 0.5,
  },
  barTrack: {
    flexDirection: 'row',
    height: 7,
    width: '100%',
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#f4f4f5',
    marginTop: 10,
    marginBottom: 8,
  },
  barTrackDark: {
    backgroundColor: '#27272a',
  },
  barSlice: {
    height: '100%',
  },
  dotLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  formulaRows: {
    gap: 2,
  },
  formulaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#f4f4f5',
  },
  formulaRowDark: {
    borderBottomColor: '#27272a',
  },
  formulaKey: {
    fontSize: 12,
    color: '#3f3f46',
  },
  formulaVal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#18181b',
  },
  monoMeta: {
    fontSize: 11,
    color: '#71717a',
  },
  formulaTotalRow: {
    backgroundColor: '#f4f4f5',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
    borderBottomWidth: 0,
  },
  formulaTotalRowDark: {
    backgroundColor: '#27272a',
  },
  formulaTotalKey: {
    fontSize: 12,
    fontWeight: '600',
    color: '#18181b',
  },
  formulaTotalKeyDark: {
    color: '#f4f4f5',
  },
  formulaTotalVal: {
    fontSize: 12,
    fontWeight: '700',
    color: '#18181b',
  },
  holidayRefSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f4f4f5',
  },
  logHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  sortBtn: {
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#fafafa',
  },
  sortBtnText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#27272a',
  },
  segmentedWrap: {
    flexDirection: 'row',
    backgroundColor: '#f4f4f5',
    borderRadius: 6,
    padding: 3,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e4e4e7',
  },
  segmentedWrapDark: {
    backgroundColor: '#09090b',
    borderColor: '#27272a',
  },
  segmentedBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 4,
    alignItems: 'center',
  },
  segmentedBtnActive: {
    backgroundColor: '#ffffff',
  },
  segmentedBtnActiveDark: {
    backgroundColor: '#27272a',
  },
  segmentedText: {
    fontSize: 11,
    fontWeight: '500',
    color: '#71717a',
  },
  searchInput: {
    backgroundColor: '#fafafa',
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 12,
    color: '#18181b',
    marginBottom: 8,
  },
  searchInputDark: {
    backgroundColor: '#09090b',
    borderColor: '#3f3f46',
    color: '#f4f4f5',
  },
  filterGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#e4e4e7',
    backgroundColor: '#fafafa',
  },
  filterChipDark: {
    borderColor: '#3f3f46',
    backgroundColor: '#27272a',
  },
  filterChipActive: {
    backgroundColor: '#18181b',
    borderColor: '#18181b',
  },
  filterChipActiveDark: {
    backgroundColor: '#f4f4f5',
    borderColor: '#f4f4f5',
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#52525b',
  },
  filterChipTextActive: {
    color: '#ffffff',
  },
  filterChipTextActiveDark: {
    color: '#09090b',
  },
  emptyBox: {
    marginTop: 8,
    paddingVertical: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 12,
    color: '#71717a',
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 4,
  },
  weekendRow: {
    backgroundColor: '#fafafa',
  },
  weekendRowDark: {
    backgroundColor: 'rgba(9,9,11,0.45)',
  },
  recentRowBorder: {
    borderTopWidth: 1,
    borderTopColor: '#f4f4f5',
  },
  recentRowBorderDark: {
    borderTopWidth: 1,
    borderTopColor: '#27272a',
  },
  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  recentDate: {
    fontSize: 12,
    fontWeight: '600',
    color: '#18181b',
  },
  dayTag: {
    fontSize: 11,
    color: '#71717a',
  },
  recentMeta: {
    fontSize: 11,
    color: '#71717a',
    marginTop: 2,
  },
  recentNotes: {
    fontSize: 11,
    color: '#52525b',
    marginTop: 2,
  },
  miniPill: {
    backgroundColor: '#f4f4f5',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  miniPillDark: {
    backgroundColor: '#27272a',
  },
  miniPillText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#27272a',
  },
  miniPillAmber: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  miniPillAmberDark: {
    backgroundColor: 'rgba(120,53,15,0.4)',
    borderColor: 'rgba(217,119,6,0.5)',
  },
  miniPillAmberText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#92400e',
  },
  rowRightCol: {
    alignItems: 'flex-end',
    gap: 5,
  },
  weekendLabel: {
    fontSize: 10,
    color: '#a1a1aa',
  },
  editPill: {
    borderWidth: 1,
    borderColor: '#e4e4e7',
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    backgroundColor: '#fafafa',
  },
  editPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#52525b',
  },
  editRowCard: {
    backgroundColor: '#fafafa',
    padding: 10,
    borderRadius: 6,
    marginVertical: 4,
    gap: 4,
  },
  editRowCardDark: {
    backgroundColor: '#27272a',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  inlineLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#52525b',
    marginBottom: 3,
  },
  inlineInput: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d4d4d8',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    color: '#18181b',
  },
  saveInlineBtn: {
    flex: 1,
    backgroundColor: '#18181b',
    borderRadius: 5,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveInlineBtnDark: {
    backgroundColor: '#f4f4f5',
  },
  saveInlineBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#ffffff',
  },
  clearInlineBtn: {
    paddingHorizontal: 14,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#fecdd3',
    backgroundColor: '#fff1f2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearInlineBtnDark: {
    borderColor: 'rgba(244,63,94,0.45)',
    backgroundColor: 'rgba(136,19,55,0.3)',
  },
  clearInlineBtnText: {
    fontSize: 11,
    fontWeight: '600',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  badgeDot: {
    width: 5,
    height: 5,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  totalsFooter: {
    marginTop: 8,
    paddingTop: 10,
    paddingHorizontal: 8,
    paddingBottom: 4,
    borderTopWidth: 1,
    borderTopColor: '#e4e4e7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  totalsFooterDark: {
    borderTopColor: '#27272a',
  },
  totalsLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#27272a',
  },
  totalsVal: {
    fontSize: 11,
    fontWeight: '600',
    color: '#18181b',
  },
});

module.exports = DashboardScreen;

(() => {
  const TARGET_LIST_PATH = "/admin/workflow_requests/waiting";
  const MIN_BREAK_MINUTES = 60;
  const BREAK_REQUIRED_AFTER_WORK_MINUTES = 6 * 60;
  const MAX_OVERTIME_MINUTES = 40 * 60;
  const STATE = {
    results: [],
    running: false
  };

  if (!location.pathname.startsWith(TARGET_LIST_PATH)) return;
  if (document.getElementById("mf-approval-helper")) return;

  const panel = document.createElement("section");
  panel.id = "mf-approval-helper";
  panel.innerHTML = `
    <div class="mf-helper-header">
      <div class="mf-helper-title">MF勤怠承認チェック</div>
      <button type="button" data-action="toggle" title="開閉">_</button>
    </div>
    <div class="mf-helper-body">
      <div class="mf-helper-note">
        一覧でチェック済みの行だけを詳細確認します。問題あり・判定不可の行は承認候補から外します。
      </div>
      <div class="mf-helper-rules">
        休憩: 6時間超勤務で60分以上 / 残業: 40時間未満 / 最後の一括承認はMF側で手動実行
      </div>
      <div class="mf-helper-tabs" role="tablist" aria-label="MF勤怠承認チェック">
        <button type="button" class="mf-helper-tab is-active" data-action="show-tab" data-tab="results" role="tab" aria-selected="true">確認</button>
        <button type="button" class="mf-helper-tab" data-action="show-tab" data-tab="rules" role="tab" aria-selected="false">ルール</button>
      </div>
      <div class="mf-helper-tab-panel" data-panel="results" role="tabpanel">
        <div class="mf-helper-targets">
          <label class="mf-helper-target-label" for="mf-helper-target-input">対象者</label>
          <textarea id="mf-helper-target-input" data-role="target-input" rows="3" placeholder="氏名を改行またはカンマ区切りで入力"></textarea>
        </div>
        <div class="mf-helper-actions">
          <button type="button" class="mf-helper-primary" data-action="auto-scan">対象者を選択して確認</button>
          <button type="button" class="mf-helper-primary" data-action="scan">チェック済みを確認</button>
          <button type="button" data-action="keep-ok" disabled>問題なしだけ残す</button>
          <button type="button" data-action="clear">表示をクリア</button>
        </div>
        <div class="mf-helper-status" data-role="status">まだ確認していません。</div>
        <div class="mf-helper-summary" data-role="summary"></div>
        <div class="mf-helper-list" data-role="list"></div>
      </div>
      <div class="mf-helper-tab-panel" data-panel="rules" role="tabpanel" hidden>
        ${renderRulesPanel()}
      </div>
    </div>
  `;
  document.body.appendChild(panel);

  panel.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    if (action === "toggle") {
      panel.classList.toggle("mf-helper-collapsed");
      button.textContent = panel.classList.contains("mf-helper-collapsed") ? "+" : "_";
      return;
    }
    if (action === "show-tab") {
      showTab(button.dataset.tab);
      return;
    }
    if (action === "auto-scan") autoSelectAndScan();
    if (action === "scan") scanSelectedRows();
    if (action === "keep-ok") keepOnlyOkRows();
    if (action === "clear") clearResults();
  });

  function setStatus(message) {
    panel.querySelector('[data-role="status"]').textContent = message;
  }

  function showTab(tabName) {
    const safeTabName = tabName === "rules" ? "rules" : "results";
    for (const tab of panel.querySelectorAll(".mf-helper-tab")) {
      const isActive = tab.dataset.tab === safeTabName;
      tab.classList.toggle("is-active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
    }
    for (const tabPanel of panel.querySelectorAll(".mf-helper-tab-panel")) {
      tabPanel.hidden = tabPanel.dataset.panel !== safeTabName;
    }
  }

  function renderRulesPanel() {
    return `
      <div class="mf-helper-rule-list">
        <div class="mf-helper-rule-card">
          <div class="mf-helper-rule-title">OK条件</div>
          <ul>
            <li>対象者として選択された勤怠承認申請であること。</li>
            <li>6時間を超える勤務日の休憩が60分以上あること。</li>
            <li>月次の残業時間が40:00未満であること。</li>
            <li>詳細データを取得でき、判定不可の項目がないこと。</li>
          </ul>
        </div>
        <div class="mf-helper-rule-card">
          <div class="mf-helper-rule-title">NG条件</div>
          <ul>
            <li>6時間を超える勤務日で休憩が60分未満、または休憩時間を取得できない場合。</li>
            <li>月次の残業時間が40:00以上の場合。</li>
            <li>詳細URL、月次残業時間など承認判断に必要な情報を取得できない場合。</li>
          </ul>
        </div>
        <div class="mf-helper-rule-card">
          <div class="mf-helper-rule-title">表示値の根拠</div>
          <ul>
            <li>所定労働時間: 時間集計の所定、または日別の所定労働時間合計。</li>
            <li>総労働時間: 時間集計の総労働、または日別の総労働時間合計。</li>
            <li>休暇日数: 休暇集計に表示される休暇名と日数。</li>
            <li>残業時間: 法定外の平日・所定休日・法定休日の合計。</li>
            <li>深夜残業時間: 深夜所定・深夜所定外・深夜法定外の合計。</li>
          </ul>
        </div>
        <div class="mf-helper-rule-card">
          <div class="mf-helper-rule-title">承認操作</div>
          <ul>
            <li>この拡張は一括承認ボタンを自動クリックしません。</li>
            <li>「問題なしだけ残す」はOK行だけチェックONにし、要確認・判定不可はチェックOFFにします。</li>
            <li>最終承認前にMF側のチェック状態と件数を確認してください。</li>
          </ul>
        </div>
      </div>
    `;
  }

  function setBusy(isBusy) {
    STATE.running = isBusy;
    panel.querySelector('[data-action="auto-scan"]').disabled = isBusy;
    panel.querySelector('[data-action="scan"]').disabled = isBusy;
    panel.querySelector('[data-action="keep-ok"]').disabled = isBusy || !STATE.results.length;
  }

  async function autoSelectAndScan() {
    if (STATE.running) return;

    const targets = parseTargetInput();
    if (!targets.length) {
      setStatus("対象者が入力されていません。氏名を改行またはカンマ区切りで入力してください。");
      return;
    }

    const workflowTargets = getWorkflowRows().map((row, index) => buildTarget(row, index));
    const matched = [];
    const unmatched = targets.slice();

    for (const target of workflowTargets) {
      const matchedText = targets.find((name) => matchesTargetPerson(target, name));
      const shouldSelect = Boolean(matchedText);
      target.checkbox.checked = shouldSelect;
      target.checkbox.dispatchEvent(new Event("change", { bubbles: true }));
      if (shouldSelect) matched.push(target);
    }

    for (const target of matched) {
      const index = unmatched.findIndex((name) => matchesTargetPerson(target, name));
      if (index >= 0) unmatched.splice(index, 1);
    }

    const unmatchedMessage = unmatched.length ? `\n未検出: ${unmatched.join(", ")}` : "";
    setStatus(`${matched.length}件を対象として選択しました。詳細確認を開始します。${unmatchedMessage}`);
    await scanSelectedRows();
  }

  function parseTargetInput() {
    const value = panel.querySelector('[data-role="target-input"]')?.value || "";
    return value
      .split(/[\n,，;；]+/)
      .map((text) => normalizeText(text))
      .filter(Boolean)
      .filter((text, index, values) => values.indexOf(text) === index);
  }

  function matchesTargetPerson(target, inputName) {
    const needle = compactText(inputName);
    if (!needle) return false;

    const candidates = [
      target.applicant,
      target.label,
      target.checkbox?.value
    ].map(compactText).filter(Boolean);

    return candidates.some((candidate) => candidate.includes(needle) || needle.includes(candidate));
  }

  async function scanSelectedRows() {
    if (STATE.running) return;

    clearHighlights();
    const targets = getSelectedWorkflowRows();
    STATE.results = [];
    renderResults();

    if (!targets.length) {
      setStatus("対象がありません。一覧の左端チェックボックスで、自分が確認する申請だけ選んでください。");
      return;
    }

    setBusy(true);
    setStatus(`${targets.length}件の詳細を確認中です...`);

    const results = [];
    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index];
      setStatus(`${index + 1}/${targets.length}件目を確認中: ${target.label}`);
      try {
        const result = await analyzeWorkflow(target);
        results.push(result);
        applyRowHighlight(result);
      } catch (error) {
        const result = {
          ...target,
          result: "unknown",
          reasons: [`詳細確認に失敗しました: ${error.message || String(error)}`],
          breakIssues: [],
          overtimeMinutes: null
        };
        results.push(result);
        applyRowHighlight(result);
      }
      STATE.results = results.slice();
      renderResults();
    }

    setStatus("確認が完了しました。問題なしだけを残してから、MoneyForward側の一括承認ボタンを手動で押してください。");
    setBusy(false);
  }

  function getSelectedWorkflowRows() {
    return getWorkflowRows()
      .map((row, index) => buildTarget(row, index))
      .filter((target) => target.checkbox.checked);
  }

  function getWorkflowRows() {
    return [...document.querySelectorAll("tr")].filter((row) => {
      const checkbox = row.querySelector('input[type="checkbox"]');
      const attendanceDetailLink = row.querySelector('.column-workflow-date a[href*="/attendances"]');
      const workflowType = normalizeText(row.querySelector(".column-workflow-type")?.textContent);
      if (checkbox && attendanceDetailLink && workflowType.includes("勤怠承認申請")) return true;

      const text = normalizeText(row.textContent);
      return checkbox && text.includes("詳細") && text.includes("申請中");
    });
  }

  function buildTarget(row, index) {
    const cells = [...row.children].map((cell) => normalizeText(cell.textContent));
    const detailUrl = findDetailUrl(row);
    const applicant = normalizeText(row.querySelector(".column-name.fs-exclude")?.textContent) || cells[1] || `選択行 ${index + 1}`;
    const requestType = normalizeText(row.querySelector(".column-workflow-type")?.textContent) || cells.find((text) => text.includes("勤怠承認申請")) || cells[3] || "";
    const period = normalizeText(row.querySelector(".column-workflow-date")?.textContent) || cells.find((text) => /\d{4}\/\d{2}\/\d{2}/.test(text)) || "";

    return {
      row,
      checkbox: row.querySelector('input[type="checkbox"]'),
      detailUrl,
      label: [applicant, requestType, period].filter(Boolean).join(" / "),
      applicant,
      requestType,
      period
    };
  }

  function findDetailUrl(row) {
    const workflowDateAnchor = row.querySelector('.column-workflow-date a[href*="/attendances"]');
    if (workflowDateAnchor) return new URL(workflowDateAnchor.getAttribute("href"), location.origin).href;

    const anchors = [...row.querySelectorAll("a[href]")];
    const detailAnchor = anchors.find((anchor) => normalizeText(anchor.textContent).includes("詳細"));
    const attendanceAnchor = anchors.find((anchor) => anchor.href.includes("/admin/workflow_requests/") && anchor.href.includes("/attendances"));
    const anchor = detailAnchor || attendanceAnchor;
    if (anchor) return new URL(anchor.getAttribute("href"), location.origin).href;

    const clickable = [...row.querySelectorAll("button, input[type='button'], input[type='submit']")]
      .find((element) => normalizeText(element.textContent || element.value).includes("詳細"));
    const form = clickable?.closest("form[action]");
    if (form) return new URL(form.getAttribute("action"), location.origin).href;

    const onclick = clickable?.getAttribute("onclick") || row.getAttribute("onclick") || "";
    const match = onclick.match(/['"]([^'"]*\/admin\/workflow_requests\/[^'"]+)['"]/);
    if (match) return new URL(match[1], location.origin).href;

    return "";
  }

  async function analyzeWorkflow(target) {
    if (!target.detailUrl) {
      return {
        ...target,
        result: "unknown",
        reasons: ["詳細URLを取得できませんでした。詳細ボタンがリンクではない可能性があります。"],
        breakIssues: [],
        overtimeMinutes: null
      };
    }

    const response = await fetch(target.detailUrl, { credentials: "include" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const aggregationProps = getAggregationProps(doc);
    const breakIssues = findBreakIssuesFromProps(aggregationProps) || findBreakIssues(doc);
    const overtimeMinutes = findMonthlyOvertimeMinutesFromProps(aggregationProps) ?? findMonthlyOvertimeMinutes(doc);
    const monthlySummary = buildMonthlySummary(aggregationProps, overtimeMinutes, breakIssues);
    const reasons = [];

    if (breakIssues.length) {
      reasons.push(`休憩NG（6時間超勤務で休憩60分未満）: ${breakIssues.map((issue) => `${issue.day}日 ${formatMinutes(issue.breakMinutes)}`).join(", ")}`);
    }
    if (overtimeMinutes !== null && overtimeMinutes >= MAX_OVERTIME_MINUTES) {
      reasons.push(`残業時間が40時間以上: ${formatMinutes(overtimeMinutes)}（法定外 平日・所定休日）`);
    }
    if (overtimeMinutes === null) {
      reasons.push("法定外残業時間を判定できませんでした。");
    }

    return {
      ...target,
      result: reasons.length ? "needs-review" : "ok",
      reasons: reasons.length ? reasons : ["問題なし"],
      breakIssues,
      overtimeMinutes,
      monthlySummary
    };
  }

  function getAggregationProps(doc) {
    const element = doc.querySelector("[data-aggregation-tables-props]");
    if (!element) return null;

    try {
      return JSON.parse(element.getAttribute("data-aggregation-tables-props"));
    } catch (_error) {
      return null;
    }
  }

  function findBreakIssuesFromProps(props) {
    const rows = props?.attendance_table_data?.attendance_table_rows || props?.attendance_table_rows;
    if (!Array.isArray(rows)) return null;

    return rows.flatMap((row) => {
      const day = extractDayFromDateString(row.date_string);
      const actualWorkingMinutes = durationValueToMinutes(row.actual_working_time ?? row.total_working_time);
      const breakMinutes = durationValueToMinutes(row.total_break_time);
      const hasClock = hasValue(row.clock_in_times) || hasValue(row.clock_out_times);
      const shouldHaveBreak = actualWorkingMinutes !== null
        ? actualWorkingMinutes > BREAK_REQUIRED_AFTER_WORK_MINUTES
        : hasClock;

      if (!day || !shouldHaveBreak) return [];
      if (breakMinutes === null || breakMinutes < MIN_BREAK_MINUTES) {
        return [{ day, breakMinutes, workingMinutes: actualWorkingMinutes }];
      }
      return [];
    });
  }

  function findMonthlyOvertimeMinutesFromProps(props) {
    const rows = props?.time_table_data?.all;
    if (!Array.isArray(rows)) return null;

    const overtimeRow = rows.find((row) => row?.name === "法定外");
    if (!overtimeRow) return null;

    const candidates = [
      overtimeRow.workdays_hhmm,
      overtimeRow.scheduled_holidays_hhmm,
      overtimeRow.legal_holidays_hhmm
    ];
    const parsed = candidates.map(durationValueToMinutes).filter((value) => value !== null);
    return parsed.length ? parsed.reduce((total, value) => total + value, 0) : null;
  }

  function buildMonthlySummary(props, overtimeMinutes, breakIssues) {
    return {
      prescribedMinutes: findMonthlyTime(props, ["所定", "所定労働時間"])
        ?? sumAttendanceRowTimes(props, ["total_prescribed_working_time", "prescribed_working_time"]),
      totalWorkingMinutes: findMonthlyTime(props, ["総労働", "総労働時間"])
        ?? sumAttendanceRowTimes(props, ["total_working_time", "actual_working_time"]),
      leaveSummary: buildLeaveSummary(props),
      overtimeMinutes,
      midnightOvertimeMinutes: findMonthlyTime(props, ["深夜所定", "深夜所定外", "深夜法定外"])
        ?? sumAttendanceRowTimes(props, ["total_midnight_working_time"]),
      breakStatus: breakIssues.length ? "NG" : "OK"
    };
  }

  function findMonthlyTime(props, names) {
    const rows = props?.time_table_data?.all;
    if (Array.isArray(rows)) {
      const matchedRows = rows.filter((row) => names.includes(row?.name));
      const values = matchedRows
        .flatMap((row) => [row.workdays_hhmm, row.scheduled_holidays_hhmm, row.legal_holidays_hhmm])
        .map(durationValueToMinutes)
        .filter((value) => value !== null);
      if (values.length) return values.reduce((total, value) => total + value, 0);
    }

    const flexColumns = props?.flex_limit_time_table_columns;
    if (Array.isArray(flexColumns)) {
      const matched = flexColumns.find((column) => names.some((name) => normalizeText(column?.name).includes(name)));
      const minutes = durationValueToMinutes(matched?.hhmm);
      if (minutes !== null) return minutes;
    }

    return null;
  }

  function sumAttendanceRowTimes(props, fields) {
    const rows = props?.attendance_table_data?.attendance_table_rows || props?.attendance_table_rows;
    if (!Array.isArray(rows)) return null;

    const minutes = rows
      .map((row) => {
        for (const field of fields) {
          const minutesValue = durationValueToMinutes(row?.[field]);
          if (minutesValue !== null) return minutesValue;
        }
        return null;
      })
      .filter((value) => value !== null);
    if (!minutes.length) return null;

    return minutes.reduce((total, value) => total + value, 0);
  }

  function buildLeaveSummary(props) {
    const leaves = props?.leave_table_columns;
    if (!Array.isArray(leaves) || !leaves.length) return "なし";

    return leaves
      .map((leave) => {
        const name = normalizeText(leave.short_name || leave.name || "休暇");
        const value = normalizeText(leave.humanized_value);
        return value ? `${name} ${value}` : name;
      })
      .join(" / ");
  }

  function findBreakIssues(doc) {
    const issues = [];
    const tables = [...doc.querySelectorAll("table")];

    for (const table of tables) {
      const parsed = parseTable(table);
      if (!parsed.headers.length || !parsed.rows.length) continue;

      const dayIndex = parsed.headers.findIndex((text) => text.includes("日付"));
      const breakIndex = parsed.headers.findIndex((text) => {
        return text.includes("休憩") && !text.includes("入り") && !text.includes("戻り") && !text.includes("みなし");
      });
      const workIndex = parsed.headers.findIndex((text) => text.includes("勤務区分"));
      const startIndex = parsed.headers.findIndex((text) => text.includes("出勤") && !text.includes("申請"));
      const endIndex = parsed.headers.findIndex((text) => text.includes("退勤"));

      if (dayIndex < 0 || breakIndex < 0) continue;

      for (const cells of parsed.rows) {
        const day = extractDay(cells[dayIndex]);
        const workType = cells[workIndex] || "";
        const hasWork = Boolean(cells[startIndex] || cells[endIndex] || cells[breakIndex]);
        const shouldHaveBreak = hasWork && !workType.includes("休日");
        if (!day || !shouldHaveBreak) continue;

        const breakMinutes = parseDuration(cells[breakIndex]);
        if (breakMinutes !== null && breakMinutes < MIN_BREAK_MINUTES) {
          issues.push({ day, breakMinutes });
        }
      }
    }

    return issues;
  }

  function findMonthlyOvertimeMinutes(doc) {
    const legalOvertimeSection = findSectionByTitle(doc, "法定外集計");
    if (legalOvertimeSection) {
      const minutes = firstDurationAfterLabel(legalOvertimeSection, "法定外");
      if (minutes !== null) return minutes;
    }

    const timeSummarySection = findSectionByTitle(doc, "時間集計");
    if (timeSummarySection) {
      const minutes = durationFromTableColumn(timeSummarySection, "平日", "法定外");
      if (minutes !== null) return minutes;
    }

    return firstDurationAfterLabel(doc.body, "法定外");
  }

  function findSectionByTitle(doc, title) {
    const nodes = [...doc.body.querySelectorAll("*")];
    const titleNode = nodes.find((node) => normalizeText(node.textContent) === title);
    if (!titleNode) return null;

    let current = titleNode;
    for (let i = 0; i < 4 && current; i += 1) {
      const table = current.querySelector?.("table") || current.nextElementSibling?.querySelector?.("table") || current.nextElementSibling;
      if (table?.tagName === "TABLE") return table;
      current = current.parentElement;
    }
    return titleNode.parentElement || titleNode;
  }

  function firstDurationAfterLabel(root, label) {
    const cells = [...root.querySelectorAll("th, td")];
    for (let index = 0; index < cells.length; index += 1) {
      const text = normalizeText(cells[index].textContent);
      if (!text.includes(label) || text.includes("60時間超")) continue;

      for (const nextCell of cells.slice(index + 1, index + 4)) {
        const minutes = parseDuration(normalizeText(nextCell.textContent));
        if (minutes !== null) return minutes;
      }
    }
    return null;
  }

  function durationFromTableColumn(table, rowName, columnName) {
    const parsed = parseTable(table);
    const columnIndex = parsed.headers.findIndex((header) => header === columnName);
    if (columnIndex < 0) return null;

    const cells = parsed.rows.find((candidate) => candidate.some((cell) => cell.includes(rowName)));
    if (!cells) return null;
    return parseDuration(cells[columnIndex]);
  }

  function parseTable(table) {
    const expanded = expandTable(table);
    const sourceRows = [...table.querySelectorAll("tr")];
    const headerRowCount = sourceRows.findIndex((row) => !row.querySelector("th"));
    const safeHeaderRowCount = headerRowCount > 0 ? headerRowCount : 1;
    const headerRows = expanded.slice(0, safeHeaderRowCount);
    const maxColumns = Math.max(0, ...expanded.map((row) => row.length));
    const headers = [];

    for (let column = 0; column < maxColumns; column += 1) {
      const parts = headerRows
        .map((row) => row[column])
        .filter(Boolean)
        .filter((value, index, values) => values.indexOf(value) === index);
      headers.push(parts.join(" "));
    }

    return {
      headers,
      rows: expanded.slice(safeHeaderRowCount)
    };
  }

  function expandTable(table) {
    const grid = [];
    const rowSpans = [];

    for (const tr of table.querySelectorAll("tr")) {
      const row = [];
      let column = 0;

      while (rowSpans[column]?.remaining > 0) {
        row[column] = rowSpans[column].text;
        rowSpans[column].remaining -= 1;
        column += 1;
      }

      for (const cell of tr.querySelectorAll("th, td")) {
        while (row[column] !== undefined) column += 1;

        const text = normalizeText(cell.textContent);
        const colspan = Math.max(1, Number(cell.getAttribute("colspan") || 1));
        const rowspan = Math.max(1, Number(cell.getAttribute("rowspan") || 1));

        for (let offset = 0; offset < colspan; offset += 1) {
          row[column + offset] = text;
          if (rowspan > 1) {
            rowSpans[column + offset] = { text, remaining: rowspan - 1 };
          }
        }
        column += colspan;
      }

      grid.push(row);
    }

    return grid;
  }

  function keepOnlyOkRows() {
    if (!STATE.results.length) return;

    for (const result of STATE.results) {
      if (!result.checkbox) continue;
      result.checkbox.checked = result.result === "ok";
      result.checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const okCount = STATE.results.filter((result) => result.result === "ok").length;
    setStatus(`問題なし ${okCount}件だけを選択状態にしました。最終確認後、MoneyForward側の一括承認ボタンを手動で押してください。`);
  }

  function clearResults() {
    STATE.results = [];
    clearHighlights();
    renderResults();
    setStatus("表示をクリアしました。");
    setBusy(false);
  }

  function clearHighlights() {
    for (const row of getWorkflowRows()) {
      row.classList.remove("mf-helper-row-ok", "mf-helper-row-review", "mf-helper-row-unknown");
    }
  }

  function applyRowHighlight(result) {
    const className = result.result === "ok"
      ? "mf-helper-row-ok"
      : result.result === "needs-review"
        ? "mf-helper-row-review"
        : "mf-helper-row-unknown";
    result.row?.classList.add(className);
  }

  function renderResults() {
    const summary = panel.querySelector('[data-role="summary"]');
    const list = panel.querySelector('[data-role="list"]');
    const okCount = STATE.results.filter((result) => result.result === "ok").length;
    const reviewCount = STATE.results.filter((result) => result.result === "needs-review").length;
    const unknownCount = STATE.results.filter((result) => result.result === "unknown").length;

    summary.innerHTML = STATE.results.length
      ? `
        <div class="mf-helper-count"><strong>${okCount}</strong>問題なし</div>
        <div class="mf-helper-count"><strong>${reviewCount}</strong>要確認</div>
        <div class="mf-helper-count"><strong>${unknownCount}</strong>判定不可</div>
      `
      : "";

    list.innerHTML = STATE.results.map((result) => `
      <div class="mf-helper-item" data-result="${escapeAttribute(result.result)}">
        <div class="mf-helper-item-header">
          <div class="mf-helper-person">${escapeHtml(result.label)}</div>
          <div class="mf-helper-badges">${renderBadges(result)}</div>
        </div>
        ${renderMonthlySummary(result.monthlySummary)}
        <div class="mf-helper-reasons">${escapeHtml(result.reasons.join("\n"))}</div>
      </div>
    `).join("");

    panel.querySelector('[data-action="keep-ok"]').disabled = STATE.running || !STATE.results.length;
  }

  function renderBadges(result) {
    const badges = [];
    if (result.result === "ok") badges.push({ text: "OK", type: "ok" });
    if (result.result === "needs-review") badges.push({ text: "要確認", type: "ng" });
    if (result.result === "unknown") badges.push({ text: "判定不可", type: "unknown" });

    if (result.breakIssues?.length) badges.push({ text: "休憩NG", type: "ng" });
    if (result.overtimeMinutes !== null && result.overtimeMinutes >= MAX_OVERTIME_MINUTES) {
      badges.push({ text: "残業40h+", type: "ng" });
    }
    if (result.monthlySummary?.midnightOvertimeMinutes > 0) badges.push({ text: "深夜あり", type: "warn" });

    return badges.map((badge) => `
      <span class="mf-helper-badge mf-helper-badge-${escapeAttribute(badge.type)}">${escapeHtml(badge.text)}</span>
    `).join("");
  }

  function renderMonthlySummary(summary) {
    if (!summary) {
      return `
      <div class="mf-helper-metrics">
        ${renderMetric("所定労働時間", "不明")}
        ${renderMetric("総労働時間", "不明")}
        ${renderMetric("休暇日数", "不明")}
        ${renderMetric("残業時間", "不明")}
        ${renderMetric("深夜残業時間", "不明")}
        ${renderMetric("休憩", "判定不可", "unknown")}
      </div>
      `;
    }

    return `
      <div class="mf-helper-metrics">
        ${renderMetric("所定労働時間", formatMinutes(summary.prescribedMinutes))}
        ${renderMetric("総労働時間", formatMinutes(summary.totalWorkingMinutes))}
        ${renderMetric("休暇日数", summary.leaveSummary || "なし")}
        ${renderMetric("残業時間", formatMinutes(summary.overtimeMinutes))}
        ${renderMetric("深夜残業時間", formatMinutes(summary.midnightOvertimeMinutes))}
        ${renderMetric("休憩", summary.breakStatus, summary.breakStatus === "OK" ? "ok" : "ng")}
      </div>
    `;
  }

  function renderMetric(label, value, status) {
    const statusClass = status ? ` mf-helper-metric-value-${status}` : "";
    return `
      <div class="mf-helper-metric">
        <span class="mf-helper-metric-label">${escapeHtml(label)}</span>
        <span class="mf-helper-metric-value${statusClass}">${escapeHtml(value)}</span>
      </div>
    `;
  }

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function compactText(value) {
    return normalizeText(value).replace(/\s+/g, "").toLowerCase();
  }

  function extractDay(value) {
    const match = normalizeText(value).match(/^(\d{1,2})/);
    return match ? Number(match[1]) : null;
  }

  function parseDuration(value) {
    const text = normalizeText(value);
    if (!text) return null;
    const match = text.match(/(\d{1,3}):(\d{2})/);
    if (!match) return null;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function durationValueToMinutes(value) {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number") return value;
    if (typeof value === "string") return parseDuration(value);
    if (typeof value !== "object") return null;

    if (typeof value.minutes === "number") return value.minutes;
    if (typeof value.hhmm === "string") return parseDuration(value.hhmm);
    if (typeof value.humanized_value === "string") return parseDuration(value.humanized_value);
    if (typeof value.value === "string") return parseDuration(value.value);
    return null;
  }

  function extractDayFromDateString(value) {
    const text = normalizeText(value);
    const match = text.match(/\d{4}-\d{2}-(\d{2})/);
    if (match) return Number(match[1]);
    return extractDay(text);
  }

  function hasValue(value) {
    if (Array.isArray(value)) return value.length > 0;
    return Boolean(value);
  }

  function formatMinutes(minutes) {
    if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return "不明";
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttribute(value) {
    return escapeHtml(value).replace(/`/g, "&#096;");
  }
})();

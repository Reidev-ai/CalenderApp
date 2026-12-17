import { QuickShare } from "./ui/component/QuickShare";
import { WelcomeGuide } from "./ui/component/WelcomeGuide";
import { version } from "../package.json";
import { connectionMessage, requestMessage } from "./utils/requestMessage";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent as ReactPointerEvent } from "react";
import type { Workbook } from "exceljs";
import { toPng } from "html-to-image";
import JSZip from "jszip";
import { Bell, Funnel, Check, ChevronLeft, ChevronRight, Download, ExternalLink, GitCompareArrows, GripVertical, Menu, MessageSquare, PanelRightOpen, Plus, RotateCcw, Search, Settings, SlidersHorizontal, Trash2, Users } from "lucide-react";
import { isDesktopApp, localSession, requestDesktop } from "./desktop";
import { LocalMembersPanel } from "./ui/component/LocalMembersPanel";
import { DesktopUpdateButton } from "./ui/component/DesktopUpdateButton";
import { mockSchedules } from "./mock/mockSchedules";
import type { AuthSession, AuthUser, CalendarViewMode, JoinRequest, MemoImage, Schedule, SidebarMode, Tag, TaskCellPriorityItem, UserRole } from "./types";
import { LoginView } from "./ui/Share/login/LoginView";
import { CalendarDayDesktop, CalendarMonthDesktop, CalendarWeekDesktop, getScheduleSegmentForDate } from "./ui/component/CalendarViews";
import { CalendarBrand } from "./ui/component/CalendarBrand";
import { SideBar } from "./ui/component/SideBar";
import { formatDateLabel, formatMonthTitle, getMonthGridDays, getWeekDays, minutesToTime, timeToMinutes, toDateKey } from "./utils/time";
import { createMonthlyWorkbook } from "./utils/exportMonthlyWorkbook";
import { createWorkbookPreview } from "./utils/workbookPreview";
import { CalendarExportPreview, type CalendarPreviewData } from "./ui/component/CalendarExportPreview";
import { ScheduleComparisonPanel } from "./ui/component/ScheduleComparisonPanel";
import type { BaselineHistory, CalendarComparison, ScheduleBaseline } from "./comparisonTypes";
import { compareSchedules, projectScheduleComparison } from "./utils/compareSchedules";

const fallbackMaxVisibleColumns = 3;
const currentMember = "佐藤";
const storageKey = "calender-schedules-v1";
const trashStorageKey = "calender-trash-v1";
const tagStorageKey = "calender-tags-v1";
const offlineStorageKey = "calender-offline-cache-v1";
const authStorageKey = "calender-auth-v1";
const memberDisplayNameStorageKey = "calender-member-display-names-v1";
const taskCellPriorityStorageKey = "calender-task-cell-priority-v1";
const mobileSidebarTopbarHeight = 158;
type CaptureTarget = "current" | "members";
type CaptureFormat = "png" | "xlsx";
type CapturePreviewData = Extract<CalendarPreviewData, { format: "png" }> | (Extract<CalendarPreviewData, { format: "xlsx" }> & { workbook: Workbook });
type SearchSort = "dateAsc" | "dateDesc" | "updatedDesc" | "siteName";
const defaultTaskCellPriority: TaskCellPriorityItem[] = [
  { id: "time", label: "開始予定時間" },
  { id: "siteName", label: "現場名" },
  { id: "members", label: "メンバー" },
  { id: "contractor", label: "元請け業者" },
  { id: "address", label: "住所" },
  { id: "memo", label: "メモ" },
];
const defaultTags: Tag[] = [
  { id: "blue", name: "通常", color: "#3b82f6" },
  { id: "green", name: "確認", color: "#22c55e" },
  { id: "orange", name: "注意", color: "#f97316" },
  { id: "red", name: "重要", color: "#ef4444" },
  { id: "purple", name: "夜間", color: "#a855f7" },
  { id: "teal", name: "調査", color: "#14b8a6" },
];

export default function App() {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      void postClientLog({
        level: "error",
        message: event.message,
        stack: event.error instanceof Error ? event.error.stack : undefined,
        path: window.location.href,
        userAgent: navigator.userAgent,
      });
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      void postClientLog({
        level: "error",
        message: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? reason.stack : undefined,
        path: window.location.href,
        userAgent: navigator.userAgent,
      });
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleUnhandledRejection);
    };
  }, []);

  const [authSession, setAuthSession] = useState<AuthSession | null>(() => {
    if (isDesktopApp) return localSession;
    const saved = localStorage.getItem(authStorageKey);
    return saved ? (JSON.parse(saved) as AuthSession) : null;
  });
  const [schedules, setSchedules] = useState<Schedule[]>(() => {
    if (isDesktopApp) return [];
    const saved = localStorage.getItem(storageKey);
    return saved ? (JSON.parse(saved) as Schedule[]) : mockSchedules;
  });
  const [trashSchedules, setTrashSchedules] = useState<Schedule[]>(() => {
    if (isDesktopApp) return [];
    const saved = localStorage.getItem(trashStorageKey);
    return saved ? (JSON.parse(saved) as Schedule[]) : [];
  });
  const [tags, setTags] = useState<Tag[]>(() => {
    if (isDesktopApp) return defaultTags;
    const saved = localStorage.getItem(tagStorageKey);
    return saved ? (JSON.parse(saved) as Tag[]) : defaultTags;
  });
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [draftNewSchedule, setDraftNewSchedule] = useState<Schedule | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(380);
  const [mobileSidebarHeight, setMobileSidebarHeight] = useState(42);
  const [settingOpen, setSettingOpen] = useState(false);
  const [capturePanelOpen, setCapturePanelOpen] = useState(false);
  const [captureRendering, setCaptureRendering] = useState(false);
  const [captureLoading, setCaptureLoading] = useState(false);
  const [captureTarget, setCaptureTarget] = useState<CaptureTarget>("current");
  const [captureFormat, setCaptureFormat] = useState<CaptureFormat>("png");
  const [captureSchedules, setCaptureSchedules] = useState<Schedule[] | null>(null);
  const [captureComparison, setCaptureComparison] = useState<CalendarComparison | undefined>();
  const [captureIncludeComparison, setCaptureIncludeComparison] = useState(true);
  const [selectedCaptureUserIds, setSelectedCaptureUserIds] = useState<string[]>([]);
  const [capturePreviewMemberId, setCapturePreviewMemberId] = useState("");
  const [capturePreviewRetry, setCapturePreviewRetry] = useState(0);
  const [capturePreview, setCapturePreview] = useState<{ input: object; data?: CapturePreviewData; error?: string } | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>("edit");
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [overlapList, setOverlapList] = useState<Schedule[]>([]);
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const role = authSession?.user.role ?? "Guest";
  const [searchQuery, setSearchQuery] = useState("");
  const [searchSort, setSearchSort] = useState<SearchSort>("dateAsc");
  const [memberFilters, setMemberFilters] = useState<string[]>([]);
  const [scopeFilters, setScopeFilters] = useState<string[]>([]);
  const [statusFilters, setStatusFilters] = useState<string[]>([]);
  const [groupUsers, setGroupUsers] = useState<AuthUser[]>([]);
  const [memberDisplayNames, setMemberDisplayNames] = useState<Record<string, string>>({});
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [groupMembersError, setGroupMembersError] = useState("");
  const [apiMessage, setApiMessage] = useState("");
  const [offlineMode, setOfflineMode] = useState(false);
  const [dirtyEditor, setDirtyEditor] = useState(false);
  const [baselineHistory, setBaselineHistory] = useState<BaselineHistory>({ baselines: [], activeBaselineId: null });
  const baseline: ScheduleBaseline | null = baselineHistory.baselines.find((item) => item.id === baselineHistory.activeBaselineId) ?? null;
  const [baselineLoaded, setBaselineLoaded] = useState(false);
  const [baselineSaving, setBaselineSaving] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [comparisonFocusId, setComparisonFocusId] = useState<string | null>(null);
  const [comparisonError, setComparisonError] = useState("");
  const [comparisonEnabled, setComparisonEnabled] = useState(() => localStorage.getItem("calender-comparison-visible-v1") !== "false");
  const [tagFilters, setTagFilters] = useState<string[]>([]);
  const [maxVisibleColumns, setMaxVisibleColumns] = useState(fallbackMaxVisibleColumns);
  const [taskCellPriority, setTaskCellPriority] = useState<TaskCellPriorityItem[]>(loadTaskCellPriority);
  const [tagContextMenu, setTagContextMenu] = useState<{ tag: Tag; x: number; y: number } | null>(null);
  const now = useCurrentTime();
  const currentMinute = now.getHours() * 60 + now.getMinutes();
  const captureStageRef = useRef<HTMLDivElement | null>(null);
  const captureQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const previousCaptureUserIdsRef = useRef<string[]>([]);
  const weekDates = useMemo(() => getWeekDays(anchorDate), [anchorDate]);
  const monthDates = useMemo(() => getMonthGridDays(anchorDate), [anchorDate]);
  const selectedSchedule = draftNewSchedule ?? schedules.find((schedule) => schedule.id === selectedScheduleId) ?? null;
  const displayGroupUsers = useMemo(
    () => groupUsers.map((user) => ({ ...user, name: memberDisplayNames[user.id]?.trim() || user.name })),
    [groupUsers, memberDisplayNames],
  );
  const displayGroupMembers = useMemo(
    () => mergeMemberNames(!isDesktopApp && authSession?.user.name ? [memberDisplayNames[authSession.user.id]?.trim() || authSession.user.name] : [], displayGroupUsers.map((user) => user.name), groupMembers),
    [authSession?.user.id, authSession?.user.name, displayGroupUsers, groupMembers, memberDisplayNames],
  );
  const allMembers = useMemo(() => [...new Set([...schedules.flatMap((schedule) => schedule.members), ...displayGroupMembers])].sort(), [schedules, displayGroupMembers]);
  const addressCandidates = useMemo(() => uniqueStrings(schedules.map((schedule) => schedule.address)), [schedules]);
  const allTags = useMemo(() => tags, [tags]);
  const visibleSchedules = useMemo(
    () => filterSchedulesByUi(schedules, role, authSession?.user.id ?? "", authSession?.user.name ?? currentMember, authSession?.user.groupId ?? "", searchQuery, memberFilters, tagFilters, scopeFilters, statusFilters),
    [authSession?.user.groupId, authSession?.user.id, authSession?.user.name, schedules, role, searchQuery, memberFilters, tagFilters, scopeFilters, statusFilters],
  );
  const baselineVisibleSchedules = useMemo(() => filterSchedulesByUi(baseline?.schedules ?? [], role, authSession?.user.id ?? "", authSession?.user.name ?? currentMember, authSession?.user.groupId ?? "", searchQuery, memberFilters, tagFilters, scopeFilters, statusFilters), [baseline, role, authSession?.user.id, authSession?.user.name, authSession?.user.groupId, searchQuery, memberFilters, tagFilters, scopeFilters, statusFilters]);
  const scheduleChanges = useMemo(() => compareSchedules(baseline, schedules, tags), [baseline, schedules, tags]);
  const calendarComparisonView = useMemo(() => comparisonEnabled && baseline
    ? projectScheduleComparison(visibleSchedules, scheduleChanges, baseline.savedAt, new Set(baselineVisibleSchedules.map((schedule) => schedule.id)), baseline.name)
    : { schedules: visibleSchedules, comparison: undefined }, [comparisonEnabled, baseline, visibleSchedules, baselineVisibleSchedules, scheduleChanges]);
  const displayedOverlapList = useMemo(() => {
    const current = new Map(calendarComparisonView.schedules.map((schedule) => [schedule.id, schedule]));
    return overlapList.flatMap((schedule) => { const updated = current.get(schedule.id); return updated ? getScheduleSegmentForDate(updated, schedule.date) : []; });
  }, [calendarComparisonView.schedules, overlapList]);
  const unreadSchedules = useMemo(
    () => visibleSchedules.filter((schedule) => !(schedule.readByUserIds ?? []).includes(authSession?.user.id ?? "") && !schedule.readBy.includes(authSession?.user.name ?? currentMember)),
    [authSession?.user.id, authSession?.user.name, visibleSchedules],
  );
  const unreadChangeSchedules = useMemo(
    () => visibleSchedules.filter((schedule) => !(schedule.changeReadBy ?? []).includes(authSession?.user.id ?? "")),
    [authSession?.user.id, visibleSchedules],
  );
  const confirmedChangeSchedules = useMemo(
    () => visibleSchedules.filter((schedule) => (schedule.changeReadBy ?? []).includes(authSession?.user.id ?? "")),
    [authSession?.user.id, visibleSchedules],
  );
  const searchActive = searchQuery.trim() !== "" || memberFilters.length > 0 || tagFilters.length > 0 || scopeFilters.length > 0 || statusFilters.length > 0;

  // Child effects request group data as soon as the authenticated view mounts.
  useLayoutEffect(() => {
    if (isDesktopApp) return;
    if (authSession) {
      localStorage.setItem(authStorageKey, JSON.stringify(authSession));
    } else {
      localStorage.removeItem(authStorageKey);
    }
  }, [authSession]);

  useEffect(() => {
    if (isDesktopApp) localStorage.setItem("calender-comparison-visible-v1", String(comparisonEnabled));
  }, [comparisonEnabled]);

  useEffect(() => {
    if (!authSession?.user.id) {
      setMemberDisplayNames({});
      return;
    }

    const allDisplayNames = readMemberDisplayNameStore();
    setMemberDisplayNames(allDisplayNames[authSession.user.id] ?? {});
  }, [authSession?.user.id]);

  useEffect(() => {
    if (!authSession?.user.id) return;
    const allDisplayNames = readMemberDisplayNameStore();
    allDisplayNames[authSession.user.id] = memberDisplayNames;
    localStorage.setItem(memberDisplayNameStorageKey, JSON.stringify(allDisplayNames));
  }, [authSession?.user.id, memberDisplayNames]);

  useEffect(() => {
    if (!authSession) return;

    void refreshServerData();
  }, [authSession?.user.groupId]);

  useEffect(() => {
    const selectableUsers = groupUsers.filter((user) => user.role !== "Guest");
    const nextIds = selectableUsers.map((user) => user.id);
    const previousIds = previousCaptureUserIdsRef.current;
    setSelectedCaptureUserIds((current) => {
      const validIds = new Set(nextIds);
      const kept = current.filter((id) => validIds.has(id));
      return previousIds.every((id) => current.includes(id)) ? nextIds : kept;
    });
    previousCaptureUserIdsRef.current = nextIds;
  }, [groupUsers]);

  useEffect(() => {
    if (!selectedScheduleId && !draftNewSchedule) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const dayCell = target.closest<HTMLElement>(".month-day-cell, .day-column");
      if (dayCell && dayCell.dataset.dateKey === selectedDateKey) return;
      if (target.closest(
        [
          ".sidebar",
          ".search-result-panel",
          ".notification-panel",
          ".filter-popover",
          ".account-panel",
          ".mobile-action-drawer",
          ".setting-drawer",
          ".capture-panel",
          ".tag-context-menu",
          ".context-menu-backdrop",
          ".desktop-update-button",
          ".comparison-panel",
          ".comparison-overlay",
          ".topbar",
          ".month-day-cell",
          ".month-task-chip",
          ".task-cell",
        ].join(","),
      )) return;

      clearSelectedSchedule();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [draftNewSchedule, selectedScheduleId, selectedDateKey, dirtyEditor]);

  function sessionChanged() {
    return !isDesktopApp && authSession?.token !== getStoredAuthToken();
  }

  async function refreshServerData() {
    if (!authSession) return;
    setApiMessage("");

    try {
      const authPayload = isDesktopApp ? { user: localSession.user } : await getApiJson<{ user: AuthUser }>("/api/auth/me");
      if (sessionChanged()) return;
      setAuthSession((current) => current ? { ...current, user: authPayload.user } : current);
      const groupId = authPayload.user.groupId;
      void refreshGroupMembers(groupId);
      const [schedulePayload, trashPayload, tagPayload, baselinePayload] = await Promise.all([
        getApiJson<{ schedules: Schedule[] }>("/api/schedules"),
        getApiJson<{ schedules: Schedule[] }>("/api/trash"),
        getApiJson<{ tags: Tag[] }>("/api/tags"),
        isDesktopApp ? requestDesktop<BaselineHistory>("GET", "/api/baselines") : Promise.resolve({ baselines: [], activeBaselineId: null }),
      ]);
      if (sessionChanged()) return;
      const cache = isDesktopApp ? null : loadOfflineCache(groupId);
      const nextSchedules = cache ? mergeLatestSchedules(schedulePayload.schedules, cache.schedules) : schedulePayload.schedules;
      const nextTrashSchedules = cache ? mergeLatestSchedules(trashPayload.schedules, cache.trashSchedules) : trashPayload.schedules;
      setSchedules(nextSchedules);
      setTrashSchedules(nextTrashSchedules);
      setTags(tagPayload.tags);
      setBaselineHistory(baselinePayload);
      setBaselineLoaded(true);
      setSelectedScheduleId((current) => current && nextSchedules.some((schedule) => schedule.id === current) ? current : null);
      setOfflineMode(false);
      if (!isDesktopApp) saveOfflineCache(groupId, nextSchedules, nextTrashSchedules, tagPayload.tags);
    } catch (error) {
      if (sessionChanged()) return;
      if (isDesktopApp) {
        setApiMessage(error instanceof Error ? error.message : "このパソコンのデータを読み込めませんでした");
        return;
      }
      const groupId = authSession.user.groupId;
      const cache = loadOfflineCache(groupId);
      if (cache) {
        setSchedules(cache.schedules);
        setTrashSchedules(cache.trashSchedules);
        setTags(cache.tags);
        setOfflineMode(true);
        setApiMessage("最新の予定を読み込めないため、この端末に前回保存した予定を表示しています。");
        return;
      }
      setOfflineMode(true);
      setApiMessage(error instanceof Error ? error.message : "予定を読み込めません。接続を確認してください。");
    }
  }

  async function refreshGroupMembers(groupId: string) {
    setGroupMembersError("");
    const fallbackMembers = !isDesktopApp && authSession?.user.name ? [authSession.user.name] : [];
    setGroupMembers((current) => mergeMemberNames(fallbackMembers, current));

    try {
      const payload = await getApiJson<{ users: AuthSession["user"][] }>(`/api/groups/${encodeURIComponent(groupId)}/members`);
      if (sessionChanged()) return;
      setGroupUsers(payload.users);
      setGroupMembers(mergeMemberNames(fallbackMembers, payload.users.map((user) => user.name)));
    } catch (error) {
      if (sessionChanged()) return;
      if (isDesktopApp) {
        setGroupMembersError(error instanceof Error ? error.message : "メンバーを読み込めませんでした");
        return;
      }
      try {
        const payload = await getApiJson<{ joinRequests: JoinRequest[] }>(`/api/join-requests?groupId=${encodeURIComponent(groupId)}`);
        if (sessionChanged()) return;
        const approvedMembers = payload.joinRequests
          .filter((request) => request.status === "approved")
          .map((request) => request.user?.name)
          .filter((name): name is string => Boolean(name));
        setGroupMembers(mergeMemberNames(fallbackMembers, approvedMembers));
        setGroupUsers([]);
        setGroupMembersError("");
      } catch {
        if (sessionChanged()) return;
        setGroupMembers((current) => mergeMemberNames(fallbackMembers, current));
        setGroupMembersError(error instanceof Error ? error.message : "グループメンバーを読み込めませんでした");
      }
    }
  }

  function updateLocalMemberDisplayName(userId: string, displayName: string) {
    setMemberDisplayNames((current) => {
      const next = { ...current };
      const normalizedName = displayName.trim();
      if (normalizedName) next[userId] = normalizedName;
      else delete next[userId];
      return next;
    });
  }

  async function updateGroupMember(userId: string, patch: Partial<Pick<AuthUser, "role">>) {
    if (!authSession) return;

    try {
      await patchApiJson<{ user: AuthUser }>(`/api/groups/${encodeURIComponent(authSession.user.groupId)}/members/${encodeURIComponent(userId)}`, patch);
      await refreshGroupMembers(authSession.user.groupId);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "メンバーを更新できませんでした");
    }
  }

  async function removeGroupMember(userId: string, memberName: string) {
    if (!authSession) return;
    if (!confirm(`${memberName} を完全に削除します。この操作は取り消せません。続けますか？`)) return;
    const typedName = prompt(`確認のため「${memberName}」と入力してください。`);
    if (typedName !== memberName && typedName !== "DELETE") {
      setApiMessage("入力が一致しなかったため削除を中止しました");
      return;
    }

    try {
      await deleteApiJson<{ user: AuthUser }>(`/api/groups/${encodeURIComponent(authSession.user.groupId)}/members/${encodeURIComponent(userId)}`);
      await refreshGroupMembers(authSession.user.groupId);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "メンバーを削除できませんでした");
    }
  }

  useEffect(() => {
    if (isDesktopApp) return;
    localStorage.setItem(storageKey, JSON.stringify(schedules));
  }, [schedules]);

  useEffect(() => {
    if (isDesktopApp) return;
    localStorage.setItem(trashStorageKey, JSON.stringify(trashSchedules));
  }, [trashSchedules]);

  useEffect(() => {
    if (isDesktopApp) return;
    localStorage.setItem(tagStorageKey, JSON.stringify(tags));
  }, [tags]);

  useEffect(() => {
    localStorage.setItem(taskCellPriorityStorageKey, JSON.stringify(taskCellPriority.map((item) => item.id)));
  }, [taskCellPriority]);

  useEffect(() => {
    if (role !== "Admin" && !(role === "User" && selectedSchedule?.isPersonal) && sidebarMode === "edit") {
      setSidebarMode("detail");
    }
  }, [role, selectedSchedule?.isPersonal, sidebarMode]);

  function confirmDiscardIfDirty() {
    return (!dirtyEditor && !draftNewSchedule) || confirm("保存していない変更があります。破棄しますか？");
  }

  function openSchedule(schedule: Schedule) {
    const mark = calendarComparisonView.comparison?.marks[schedule.id];
    if (mark?.readonly) {
      setComparisonFocusId(mark.sourceId);
      setComparisonOpen(true);
      return;
    }
    if (!confirmDiscardIfDirty()) return;
    setDraftNewSchedule(null);
    setSelectedScheduleId(schedule.id);
    setSidebarMode(role === "Admin" || (role === "User" && schedule.isPersonal) ? "edit" : "detail");
    setSidebarOpen(true);
  }

  function openOverlapList(schedules: Schedule[]) {
    if (!confirmDiscardIfDirty()) return;
    setDraftNewSchedule(null);
    setOverlapList(schedules);
    setSidebarMode("overlapList");
    setSidebarOpen(true);
  }

  function changeSidebarMode(mode: SidebarMode) {
    if (mode === "overlapList") {
      if (!confirmDiscardIfDirty()) return;
    }
    if (mode !== "edit") setDraftNewSchedule(null);
    setSidebarMode(mode);
  }

  function moveScheduleByDrag(schedule: Schedule, nextDate: string, nextStartMinutes: number) {
    if (role !== "Admin" && !(role === "User" && schedule.isPersonal && schedule.ownerUserId === authSession?.user.id)) {
      setApiMessage("この予定を移動する権限がありません");
      return;
    }
    if (!confirmDiscardIfDirty()) return;

    const original = schedules.find((item) => item.id === schedule.id);
    if (!original) {
      setApiMessage("移動する予定が見つかりません");
      return;
    }

    const durationMinutes = getScheduleDurationMinutes(original);
    const nextStart = Math.max(0, Math.min(1439, nextStartMinutes));
    const nextEndTotal = nextStart + durationMinutes;
    const endDayOffset = Math.floor(nextEndTotal / 1440);
    const endMinutes = nextEndTotal % 1440;
    const nextSchedule = {
      ...original,
      date: nextDate,
      endDate: addDaysToDateKey(nextDate, endDayOffset),
      startTime: minutesToTime(nextStart),
      endTime: minutesToTime(endMinutes),
    };

    void saveSchedule(nextSchedule).catch(() => undefined);
  }

  async function saveSchedule(schedule: Schedule) {
    const normalizedSchedule = normalizeScheduleDateRange({
      ...schedule,
      groupId: schedule.groupId ?? authSession?.user.groupId,
      ownerUserId: schedule.ownerUserId ?? (schedule.isPersonal ? authSession?.user.id : undefined),
      memoImages: stripMemoImageDataUrls(schedule.memoImages),
      isPersonal: role === "User" ? true : schedule.isPersonal,
    });
    const exists = schedules.some((item) => item.id === normalizedSchedule.id);

    try {
      const payload = exists
        ? await putApiJson<{ schedule: Schedule }>(`/api/schedules/${encodeURIComponent(normalizedSchedule.id)}`, normalizedSchedule)
        : await postApiJson<{ schedule: Schedule }>("/api/schedules", normalizedSchedule);
      const savedSchedule = {
        ...payload.schedule,
        groupId: payload.schedule.groupId ?? normalizedSchedule.groupId,
        ownerUserId: payload.schedule.ownerUserId ?? normalizedSchedule.ownerUserId,
      };
      setSchedules((current) => {
        const hasSchedule = current.some((item) => item.id === savedSchedule.id);
        return hasSchedule ? current.map((item) => (item.id === savedSchedule.id ? savedSchedule : item)) : [...current, savedSchedule];
      });
      setSelectedScheduleId(savedSchedule.id);
      setDraftNewSchedule(null);
      setSidebarMode("edit");
      setDirtyEditor(false);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "予定を保存できませんでした");
      throw error;
    }
  }

  async function uploadMemoImage(file: File, onProgress: (progress: number) => void) {
    onProgress(5);
    const dataUrl = await readFileAsDataUrl(file, (progress) => onProgress(progress * 0.35));
    onProgress(35);
    const payload = await postApiJsonWithProgress<{ image: MemoImage }>(
      "/api/memo-images",
      {
        name: file.name,
        type: file.type,
        dataUrl,
      },
      (progress) => onProgress(35 + progress * 0.65),
    );
    onProgress(100);
    return { ...payload.image, dataUrl };
  }

  async function deleteSchedule(scheduleId: string) {
    const target = schedules.find((schedule) => schedule.id === scheduleId);
    if (!target || !confirm("この予定をごみ箱に移動しますか？")) return;

    try {
      const payload = await deleteApiJson<{ schedule: Schedule }>(`/api/schedules/${encodeURIComponent(scheduleId)}`);
      setSchedules((current) => current.filter((schedule) => schedule.id !== scheduleId));
      setTrashSchedules((current) => [payload.schedule, ...current]);
      setSelectedScheduleId(null);
      setDraftNewSchedule(null);
      setDirtyEditor(false);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "予定を削除できませんでした");
    }
  }

  async function restoreSchedule(schedule: Schedule) {
    try {
      const payload = await postApiJson<{ schedule: Schedule }>(`/api/trash/${encodeURIComponent(schedule.id)}/restore`);
      setTrashSchedules((current) => current.filter((item) => item.id !== payload.schedule.id));
      setSchedules((current) => [...current, payload.schedule]);
      setSelectedScheduleId(payload.schedule.id);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "予定を元に戻せませんでした");
    }
  }

  function duplicateSchedule(schedule: Schedule) {
    if (!confirmDiscardIfDirty()) return;
    const duplicated = {
      ...schedule,
      id: createScheduleId(),
      readBy: [],
      readByUserIds: [],
    };
    void saveSchedule(duplicated).catch(() => undefined);
  }

  function clearSelectedSchedule() {
    if (!confirmDiscardIfDirty()) return;
    setDraftNewSchedule(null);
    setSelectedScheduleId(null);
    setSidebarMode("detail");
    setSidebarOpen(false);
  }

  function createNewSchedule() {
    if (role !== "Admin" && role !== "User") return;
    if (!confirmDiscardIfDirty()) return;
    const dateKey = selectedDateKey ?? toDateKey(anchorDate);
    const { startTime, endTime, endDayOffset } = getDefaultScheduleTimeRange(new Date());
    const isPersonal = role === "User";
    const schedule: Schedule = {
      id: createScheduleId(),
      groupId: authSession?.user.groupId,
      ownerUserId: isPersonal ? authSession?.user.id : undefined,
      siteName: isPersonal ? "個人の予定" : "新規現場",
      content: "",
      date: dateKey,
      endDate: addDaysToDateKey(dateKey, endDayOffset),
      startTime,
      endTime,
      members: isPersonal && authSession?.user.name ? [authSession.user.name] : [],
      memberIds: isPersonal && authSession?.user.id ? [authSession.user.id] : [],
      contractor: "",
      address: "",
      memo: "",
      memoImages: [],
      tagColor: "#3b82f6",
      tagColors: ["#3b82f6"],
      readBy: [],
      readByUserIds: [],
      isPersonal,
    };
    setDraftNewSchedule(schedule);
    setSelectedScheduleId(schedule.id);
    setSidebarMode("edit");
    setDirtyEditor(true);
    setSidebarOpen(true);
  }

  async function markSelectedAsRead() {
    if (!selectedSchedule) return;
    try {
      const payload = await postApiJson<{ schedule: Schedule }>(`/api/schedules/${encodeURIComponent(selectedSchedule.id)}/read`, { member: authSession?.user.name ?? currentMember });
      setSchedules((current) => current.map((schedule) => (schedule.id === payload.schedule.id ? payload.schedule : schedule)));
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "既読にできませんでした");
    }
  }

  async function markScheduleChangeAsRead(schedule: Schedule) {
    try {
      const payload = await postApiJson<{ schedule: Schedule }>(`/api/schedules/${encodeURIComponent(schedule.id)}/change-read`);
      setSchedules((current) => current.map((item) => (item.id === payload.schedule.id ? payload.schedule : item)));
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "変更通知を確認済みにできませんでした");
    }
  }

  function startSidebarResize(event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (window.matchMedia("(max-width: 720px)").matches) {
      const startY = event.clientY;
      const startHeight = mobileSidebarHeight;
      const viewportHeight = window.innerHeight || 1;
      const maxHeight = ((viewportHeight - mobileSidebarTopbarHeight) / viewportHeight) * 100;
      const onPointerMove = (moveEvent: PointerEvent) => {
        const deltaDvh = ((startY - moveEvent.clientY) / viewportHeight) * 100;
        setMobileSidebarHeight(Math.min(maxHeight, Math.max(24, startHeight + deltaDvh)));
      };
      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
      };
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      return;
    }

    const startX = event.clientX;
    const startWidth = sidebarWidth;
    const onPointerMove = (moveEvent: PointerEvent) => {
      const nextWidth = startWidth - (moveEvent.clientX - startX);
      setSidebarWidth(Math.min(620, Math.max(300, nextWidth)));
    };
    const onPointerUp = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  }

  async function addTag() {
    try {
      const payload = await postApiJson<{ tag: Tag }>("/api/tags", { id: createScheduleId(), name: "新しい分類", color: "#64748b" });
      setTags((current) => [...current, payload.tag]);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "分類を追加できませんでした");
    }
  }

  async function updateTag(tagId: string, patch: Partial<Tag>) {
    try {
      const payload = await patchApiJson<{ tag: Tag }>(`/api/tags/${encodeURIComponent(tagId)}`, patch);
      setTags((current) => current.map((tag) => (tag.id === tagId ? payload.tag : tag)));
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "分類を更新できませんでした");
    }
  }

  function openTagContextMenu(tag: Tag, x: number, y: number) {
    setTagContextMenu({ tag, x, y });
  }

  async function deleteTag(tag: Tag) {
    try {
      await deleteApiJson<{ tag: Tag }>(`/api/tags/${encodeURIComponent(tag.id)}`);
      setTags((current) => current.filter((item) => item.id !== tag.id));
      setSchedules((current) => current.map((schedule) => removeTagFromSchedule(schedule, tag.color)));
      setTrashSchedules((current) => current.map((schedule) => removeTagFromSchedule(schedule, tag.color)));
      setTagFilters((current) => current.filter((color) => color !== tag.color));
      setTagContextMenu(null);
      setApiMessage("");
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "分類を削除できませんでした");
    }
  }

  function moveAnchor(step: number) {
    setSelectedDateKey(null);
    setAnchorDate((current) => {
      const next = new Date(current);
      if (viewMode === "month") {
        next.setMonth(current.getMonth() + step, 1);
        const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
        next.setDate(Math.min(current.getDate(), lastDay));
      }
      if (viewMode === "week") next.setDate(next.getDate() + step * 7);
      if (viewMode === "day") next.setDate(next.getDate() + step);
      return next;
    });
  }

  function selectDate(dateKey: string, hiddenSchedules: Schedule[] = []) {
    if (!confirmDiscardIfDirty()) return;
    setDraftNewSchedule(null);
    setSelectedDateKey(dateKey);
    setSelectedScheduleId(null);
    setAnchorDate(dateKeyToDate(dateKey));
    if (hiddenSchedules.length > 0) {
      setOverlapList(hiddenSchedules);
      setSidebarMode("overlapList");
      setSidebarOpen(true);
    } else {
      setSidebarMode("detail");
      setSidebarOpen(false);
    }
  }

  function changeViewMode(mode: CalendarViewMode) {
    if (selectedDateKey) setAnchorDate(dateKeyToDate(selectedDateKey));
    setViewMode(mode);
  }

  function goToday() {
    const today = new Date();
    setAnchorDate(today);
    setSelectedDateKey(toDateKey(today));
  }

  const renderCalendarImage = useCallback((schedulesForCapture: Schedule[], isCurrent: () => boolean = () => true, comparisonForCapture?: CalendarComparison) => {
    // Preview refreshes and multi-member downloads share one hidden render stage.
    const render = captureQueueRef.current.then(async () => {
      if (!isCurrent()) throw new Error("見本の作成を中止しました");
      setCaptureSchedules(schedulesForCapture);
      setCaptureComparison(comparisonForCapture);
      setCaptureRendering(true);
      try {
        await document.fonts.ready;
        await nextAnimationFrame();
        await nextAnimationFrame();
        if (!isCurrent()) throw new Error("見本の作成を中止しました");
        if (!captureStageRef.current) throw new Error("画像の保存準備ができませんでした");
        return await toPng(captureStageRef.current, { width: 1920, height: 1080, pixelRatio: 1, cacheBust: true, skipFonts: true, backgroundColor: "#ffffff" });
      } finally {
        setCaptureRendering(false);
        setCaptureSchedules(null);
        setCaptureComparison(undefined);
      }
    });
    captureQueueRef.current = render.catch(() => undefined);
    return render;
  }, [viewMode, anchorDate, taskCellPriority, maxVisibleColumns, currentMinute, role, authSession?.user.id, authSession?.user.name, selectedDateKey]);

  const captureMembers = useMemo(() => groupUsers.filter((user) => user.role !== "Guest"), [groupUsers]);
  const captureExportUsers = useMemo(() => captureMembers.filter((user) => selectedCaptureUserIds.includes(user.id)), [captureMembers, selectedCaptureUserIds]);
  const previewMember = captureExportUsers.find((user) => user.id === capturePreviewMemberId) ?? captureExportUsers[0];
  const getCaptureView = useCallback((users?: AuthUser[]) => {
    const matches = (schedule: Schedule) => !users || users.some((user) => schedule.memberIds?.includes(user.id) || schedule.members.includes(user.name));
    const current = visibleSchedules.filter(matches);
    return captureIncludeComparison && baseline
      ? projectScheduleComparison(current, scheduleChanges, baseline.savedAt, new Set(baselineVisibleSchedules.filter(matches).map((schedule) => schedule.id)), baseline.name)
      : { schedules: current, comparison: undefined };
  }, [visibleSchedules, baselineVisibleSchedules, captureIncludeComparison, baseline, scheduleChanges]);
  const capturePreviewView = useMemo(() => {
    if (captureTarget === "current") return getCaptureView();
    const users = captureFormat === "xlsx" ? captureExportUsers : previewMember ? [previewMember] : [];
    return getCaptureView(users);
  }, [captureTarget, captureFormat, captureExportUsers, previewMember, getCaptureView]);
  const capturePreviewInput = useMemo(() => ({
    format: captureFormat, schedules: capturePreviewView.schedules, comparison: capturePreviewView.comparison, anchorDate, renderCalendarImage,
    valid: captureTarget === "current" || captureExportUsers.length > 0, retry: capturePreviewRetry,
  }), [captureFormat, capturePreviewView, anchorDate, renderCalendarImage, captureTarget, captureExportUsers.length, capturePreviewRetry]);

  useEffect(() => {
    if (!capturePanelOpen) { setCapturePreview(null); return; }
    if (!capturePreviewInput.valid) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          let data: CapturePreviewData;
          if (capturePreviewInput.format === "xlsx") {
            const workbook = await createMonthlyWorkbook(capturePreviewInput.anchorDate, capturePreviewInput.schedules, capturePreviewInput.comparison);
            data = { format: "xlsx", workbook, sheets: createWorkbookPreview(workbook) };
          } else {
            data = { format: "png", dataUrl: await capturePreviewInput.renderCalendarImage(capturePreviewInput.schedules, () => !cancelled, capturePreviewInput.comparison) };
          }
          if (!cancelled) setCapturePreview({ input: capturePreviewInput, data });
        } catch (error) {
          if (!cancelled) setCapturePreview({ input: capturePreviewInput, error: error instanceof Error ? error.message : "見本を作成できませんでした" });
        }
      })();
    }, 120);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [capturePanelOpen, capturePreviewInput]);

  const currentCapturePreview = capturePreview?.input === capturePreviewInput ? capturePreview : null;
  const capturePreviewStatus = !capturePreviewInput.valid ? "empty" : currentCapturePreview?.data ? "ready" : currentCapturePreview?.error ? "error" : "loading";

  async function downloadCalendarImage() {
    if (captureLoading || currentCapturePreview?.data?.format !== "png") return;
    setCaptureLoading(true);

    try {
      downloadDataUrl(currentCapturePreview.data.dataUrl, `${getCalendarExportBaseName(viewMode, anchorDate)}.png`);
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "画像を作成できませんでした");
    } finally {
      setCaptureLoading(false);
    }
  }

  async function downloadMemberCalendarImages() {
    if (captureLoading || currentCapturePreview?.data?.format !== "png") return;
    const exportUsers = captureExportUsers;
    if (exportUsers.length === 0) {
      setApiMessage("保存する範囲のメンバーがいません");
      return;
    }

    setCaptureLoading(true);

    try {
      if (exportUsers.length === 1) {
        const user = exportUsers[0];
        const dataUrl = currentCapturePreview.data.dataUrl;
        downloadDataUrl(dataUrl, `${getCalendarExportBaseName(viewMode, anchorDate)}-${safeFileName(user.name)}.png`);
        return;
      }

      const zip = new JSZip();
      for (const user of exportUsers) {
        const memberView = getCaptureView([user]);
        const dataUrl = user.id === previewMember?.id ? currentCapturePreview.data.dataUrl : await renderCalendarImage(memberView.schedules, undefined, memberView.comparison);
        zip.file(
          `${getCalendarExportBaseName(viewMode, anchorDate)}-${safeFileName(user.name)}.png`,
          dataUrlToBase64(dataUrl),
          { base64: true },
        );
      }
      const blob = await zip.generateAsync({ type: "blob" });
      downloadBlob(blob, `${getCalendarExportBaseName(viewMode, anchorDate)}.zip`);
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "メンバー別画像を作成できませんでした");
    } finally {
      setCaptureLoading(false);
    }
  }

  async function downloadMonthlyExcel() {
    if (captureLoading || currentCapturePreview?.data?.format !== "xlsx") return;
    setCaptureLoading(true);
    try {
      const bytes = new Uint8Array(await currentCapturePreview.data.workbook.xlsx.writeBuffer());
      downloadBlob(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${getCalendarExportBaseName("month", anchorDate)}.xlsx`);
    } catch (error) {
      setApiMessage(error instanceof Error ? error.message : "Excelを作成できませんでした");
    } finally {
      setCaptureLoading(false);
    }
  }

  async function updateBaselineHistory(method: string, path: string, body: unknown) {
    if (!isDesktopApp || !baselineLoaded || baselineSaving) return false;
    setBaselineSaving(true);
    setComparisonError("");
    try {
      const result = await requestDesktop<BaselineHistory>(method, path, body);
      setBaselineHistory(result);
      setComparisonFocusId(null);
      return true;
    } catch (error) {
      setComparisonError(error instanceof Error ? error.message : "記録を更新できませんでした");
      return false;
    } finally { setBaselineSaving(false); }
  }

  async function saveBaseline(name: string) {
    if (dirtyEditor || draftNewSchedule) return false;
    const saved = await updateBaselineHistory("POST", "/api/baselines", { name });
    if (saved) setComparisonEnabled(true);
    return saved;
  }

  function logout() {
    void postApiJson("/api/auth/logout", {}).catch(() => {
      // Logout must clear the local session even if the API is already unreachable.
    });
    setAuthSession(null);
    setSelectedScheduleId(null);
    setSidebarMode("detail");
  }

  function clearLocalCache() {
    if (!confirm("すべてのグループのキャッシュをこの端末から削除しますか？\n共有カレンダーの予定は消えません。この端末にしかない変更は元に戻せません。")) return;
    clearCalendarLocalCache();
    setSchedules([]);
    setTrashSchedules([]);
    setApiMessage("この端末のキャッシュを削除しました");
    if (authSession) void refreshServerData();
  }

  if (!authSession) {
    return <LoginView onAuthenticated={setAuthSession} />;
  }

  const periodTitle = viewMode === "month" ? formatMonthTitle(anchorDate)
    : viewMode === "week" ? `${weekDates[0].getFullYear()}年 ${formatDateLabel(weekDates[0])} – ${formatDateLabel(weekDates[6])}`
    : `${anchorDate.getFullYear()}年${anchorDate.getMonth() + 1}月${anchorDate.getDate()}日`;
  const calendarTitleActions = (
    <div className="calendar-title-actions">
      <h1 aria-live="polite" className={viewMode}>{periodTitle}</h1>
      <div className="calendar-period-nav" role="group" aria-label="表示期間">
        <button className="icon-button" aria-label="前へ" onClick={() => moveAnchor(-1)}><ChevronLeft size={20} /></button>
        <button className="icon-button" aria-label="次へ" onClick={() => moveAnchor(1)}><ChevronRight size={20} /></button>
        <button className="secondary-button" onClick={goToday}>今日</button>
      </div>
      <div className="segmented-control" role="group" aria-label="表示切替">
        <button className={viewMode === "month" ? "active" : ""} aria-pressed={viewMode === "month"} onClick={() => changeViewMode("month")}>月</button>
        <button className={viewMode === "week" ? "active" : ""} aria-pressed={viewMode === "week"} onClick={() => changeViewMode("week")}>週</button>
        <button className={viewMode === "day" ? "active" : ""} aria-pressed={viewMode === "day"} onClick={() => changeViewMode("day")}>日</button>
      </div>
    </div>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" href="#calendar-workspace">カレンダーへ移動</a>
      <TopBar
        periodControls={calendarTitleActions}
        tools={<>
          {isDesktopApp && (
            <button className="secondary-button comparison-open-button" aria-label="予定の変更点を開く"
              title="今の予定を記録して、後から変更点を確認できます" onClick={() => { setComparisonFocusId(null); setComparisonOpen(true); }}>
              <GitCompareArrows size={22} aria-hidden="true" />
              <span>変更点</span>
              {baseline && scheduleChanges.length > 0 && <span className="comparison-count">{scheduleChanges.length}</span>}
            </button>
          )}
          <button className="secondary-button export-shortcut" onClick={() => setCapturePanelOpen(true)}>
            <Download size={22} aria-hidden="true" />画像・Excel
          </button>
          {!sidebarOpen && (selectedSchedule || sidebarMode === "overlapList") && (
            <button className="icon-button" aria-controls="schedule-sidebar" aria-label="予定欄を開く" onClick={() => setSidebarOpen(true)}>
              <PanelRightOpen size={20} />
            </button>
          )}
        </>}
        role={role}
        searchQuery={searchQuery}
        memberFilters={memberFilters}
        scopeFilters={scopeFilters}
        statusFilters={statusFilters}
        tagFilters={tagFilters}
        members={allMembers}
        tags={allTags}
        unreadCount={unreadChangeSchedules.length}
        userName={authSession.user.name}
        groupId={authSession.user.groupId}
        groupMembers={displayGroupMembers}
        groupUsers={groupUsers}
        groupMembersError={groupMembersError}
        memberDisplayNames={memberDisplayNames}
        onWorkspaceRefresh={refreshServerData}
        updateBlocked={dirtyEditor || Boolean(draftNewSchedule) || captureLoading || capturePanelOpen || captureRendering || comparisonOpen || baselineSaving}
        onUpdateBlocked={() => setApiMessage("編集中の内容を保存またはキャンセルしてから更新してください。")}
        onUpdateGroupMember={updateGroupMember}
        onUpdateMemberDisplayName={updateLocalMemberDisplayName}
        onRemoveGroupMember={removeGroupMember}
        onGroupMembersRefresh={() => refreshGroupMembers(authSession.user.groupId)}
        onOpenSetting={() => setSettingOpen(true)}
        onOpenNotifications={() => setNotificationOpen((value) => !value)}
        onLogout={logout}
        onSearchQueryChange={setSearchQuery}
        onMemberFiltersChange={setMemberFilters}
        onScopeFiltersChange={setScopeFilters}
        onStatusFiltersChange={setStatusFilters}
        onTagFiltersChange={setTagFilters}
        onCreateNew={createNewSchedule}
      />
      <main
        id="calendar-workspace"
        tabIndex={-1}
        className={`workspace ${sidebarOpen ? "sidebar-visible" : "sidebar-hidden"}`}
        style={{
          gridTemplateColumns: sidebarOpen ? `minmax(0, 1fr) min(${sidebarWidth}px, 46vw)` : "minmax(0, 1fr) 0px",
          "--mobile-sidebar-height": `${mobileSidebarHeight}dvh`,
        } as CSSProperties}
      >
        {(apiMessage || offlineMode) && <div className="api-message-banner" role="status">{apiMessage || "最新の予定を読み込めません。接続を確認してください。"}</div>}
        {searchActive && (
          <SearchResultPanel
            schedules={visibleSchedules}
            sort={searchSort}
            onSortChange={setSearchSort}
            onSelectSchedule={openSchedule}
            onClear={() => {
              setSearchQuery("");
              setMemberFilters([]);
              setScopeFilters([]);
              setStatusFilters([]);
              setTagFilters([]);
            }}
          />
        )}
        {notificationOpen && (
          <>
            <button className="panel-light-dismiss" aria-label="通知を閉じる" onClick={() => setNotificationOpen(false)} />
            <NotificationPanel
              unreadSchedules={unreadChangeSchedules}
              confirmedSchedules={confirmedChangeSchedules}
              onSelectSchedule={(schedule) => {
                openSchedule(schedule);
                setNotificationOpen(false);
              }}
              onMarkAsRead={(schedule) => {
                void markScheduleChangeAsRead(schedule);
              }}
            />
          </>
        )}
        <button className="workspace-clear-hit-area" aria-label="選択を解除" onClick={clearSelectedSchedule} />
        {viewMode === "month" ? (
          <CalendarMonthDesktop
            anchorDate={anchorDate}
            monthDates={monthDates}
            schedules={calendarComparisonView.schedules}
            comparison={calendarComparisonView.comparison}
            role={role}
            currentUserId={authSession.user.id}
            currentUserName={authSession.user.name}
            taskCellPriority={taskCellPriority}
            selectedDateKey={selectedDateKey}
            hideTitle
            onSelectDate={selectDate}
            onSelectSchedule={openSchedule}
            onOpenHiddenList={openOverlapList}
            onMoveScheduleDate={(schedule, dateKey) => moveScheduleByDrag(schedule, dateKey, timeToMinutes(schedule.startTime))}
          />
        ) : viewMode === "day" ? (
          <CalendarDayDesktop
            date={anchorDate}
            schedules={calendarComparisonView.schedules}
            comparison={calendarComparisonView.comparison}
            fallbackMaxVisibleColumns={maxVisibleColumns}
            currentMinute={currentMinute}
            role={role}
            currentUserId={authSession.user.id}
            currentUserName={authSession.user.name}
            taskCellPriority={taskCellPriority}
            hideTitle
            onSelectSchedule={openSchedule}
            onOpenOverlapList={openOverlapList}
            onMoveSchedule={moveScheduleByDrag}
          />
        ) : (
          <CalendarWeekDesktop
            weekDates={weekDates}
            schedules={calendarComparisonView.schedules}
            comparison={calendarComparisonView.comparison}
            fallbackMaxVisibleColumns={maxVisibleColumns}
            currentMinute={currentMinute}
            role={role}
            currentUserId={authSession.user.id}
            currentUserName={authSession.user.name}
            taskCellPriority={taskCellPriority}
            hideTitle
            onSelectSchedule={openSchedule}
            onOpenOverlapList={openOverlapList}
            onMoveSchedule={moveScheduleByDrag}
          />
        )}
        <SideBar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          role={role}
          mode={sidebarMode}
          mobileHeightDvh={mobileSidebarHeight}
          selectedSchedule={selectedSchedule}
          currentUserId={authSession.user.id}
          currentUserName={authSession.user.name}
          overlapList={displayedOverlapList}
          comparison={calendarComparisonView.comparison}
          tags={tags}
          addressCandidates={addressCandidates}
          groupMembers={displayGroupMembers}
          groupUsers={groupUsers}
          memberDisplayNames={memberDisplayNames}
          groupMembersError={groupMembersError}
          onModeChange={changeSidebarMode}
          onSelectSchedule={openSchedule}
          onSaveSchedule={saveSchedule}
          onUploadMemoImage={uploadMemoImage}
          onDeleteSchedule={deleteSchedule}
          onDuplicateSchedule={duplicateSchedule}
          onMarkAsRead={markSelectedAsRead}
          onAddTag={addTag}
          onUpdateTag={updateTag}
          onOpenTagContextMenu={openTagContextMenu}
          onStartResize={startSidebarResize}
          onDirtyChange={setDirtyEditor}
        />
      </main>
      <SettingDrawer
        open={settingOpen}
        tags={tags}
        taskCellPriority={taskCellPriority}
        trashSchedules={trashSchedules}
        captureLoading={captureLoading}
        onOpenCapturePanel={() => setCapturePanelOpen(true)}
        onTaskCellPriorityChange={setTaskCellPriority}
        onTaskCellPriorityReset={() => setTaskCellPriority(defaultTaskCellPriority)}
        onAddTag={addTag}
        onUpdateTag={updateTag}
        onRestoreSchedule={restoreSchedule}
        onOpenTagContextMenu={openTagContextMenu}
        onClearLocalCache={clearLocalCache}
        onClose={() => setSettingOpen(false)}
      />
      {comparisonOpen && isDesktopApp && <ScheduleComparisonPanel baseline={baseline} baselines={baselineHistory.baselines} changes={scheduleChanges} enabled={comparisonEnabled} loading={baselineSaving} blocked={!baselineLoaded || dirtyEditor || Boolean(draftNewSchedule)} error={comparisonError} focusId={comparisonFocusId} onEnabledChange={setComparisonEnabled} onSave={saveBaseline} onSelect={(id) => updateBaselineHistory("PATCH", "/api/baseline", { id })} onRename={(id, name) => updateBaselineHistory("PATCH", `/api/baselines/${encodeURIComponent(id)}`, { name })} onDelete={(id) => updateBaselineHistory("DELETE", `/api/baselines/${encodeURIComponent(id)}`, { confirmId: id })} onClose={() => setComparisonOpen(false)} />}
      {capturePanelOpen && (
        <CalendarCapturePanel
          viewMode={viewMode}
          anchorDate={anchorDate}
          role={role}
          target={captureTarget}
          format={captureFormat}
          memberCount={captureMembers.length}
          members={captureMembers}
          selectedMemberIds={selectedCaptureUserIds}
          loading={captureLoading}
          hasBaseline={Boolean(baseline)}
          includeComparison={captureIncludeComparison}
          onIncludeComparisonChange={setCaptureIncludeComparison}
          previewData={currentCapturePreview?.data ?? null}
          previewStatus={capturePreviewStatus}
          previewError={currentCapturePreview?.error}
          previewMembers={captureFormat === "png" && captureTarget === "members" ? captureExportUsers : []}
          previewMemberId={previewMember?.id ?? ""}
          onPreviewMemberChange={setCapturePreviewMemberId}
          onPreviewRetry={() => setCapturePreviewRetry((value) => value + 1)}
          onTargetChange={setCaptureTarget}
          onFormatChange={setCaptureFormat}
          onSelectedMembersChange={setSelectedCaptureUserIds}
          onDownload={() => {
            if (captureFormat === "xlsx") {
              void downloadMonthlyExcel();
              return;
            }
            if (captureTarget === "members") {
              void downloadMemberCalendarImages();
              return;
            }
            void downloadCalendarImage();
          }}
          onClose={() => setCapturePanelOpen(false)}
        />
      )}
      {captureRendering && (
        <div className="calendar-capture-layer" aria-hidden="true">
          <div className="calendar-capture-stage" ref={captureStageRef}>
            {viewMode === "month" ? (
              <CalendarMonthDesktop
                showTimeRange
                anchorDate={anchorDate}
                monthDates={monthDates}
                schedules={captureSchedules ?? visibleSchedules}
                comparison={captureComparison}
                role={role}
                currentUserId={authSession.user.id}
                currentUserName={authSession.user.name}
                taskCellPriority={taskCellPriority}
                selectedDateKey={selectedDateKey}
                onSelectDate={() => undefined}
                onSelectSchedule={() => undefined}
                onOpenHiddenList={() => undefined}
                onMoveScheduleDate={() => undefined}
              />
            ) : viewMode === "day" ? (
              <CalendarDayDesktop
                date={anchorDate}
                schedules={captureSchedules ?? visibleSchedules}
                comparison={captureComparison}
                fallbackMaxVisibleColumns={maxVisibleColumns}
                currentMinute={currentMinute}
                role={role}
                currentUserId={authSession.user.id}
                currentUserName={authSession.user.name}
                taskCellPriority={taskCellPriority}
                onSelectSchedule={() => undefined}
                onOpenOverlapList={() => undefined}
                onMoveSchedule={() => undefined}
              />
            ) : (
              <CalendarWeekDesktop
                weekDates={weekDates}
                schedules={captureSchedules ?? visibleSchedules}
                comparison={captureComparison}
                fallbackMaxVisibleColumns={maxVisibleColumns}
                currentMinute={currentMinute}
                role={role}
                currentUserId={authSession.user.id}
                currentUserName={authSession.user.name}
                taskCellPriority={taskCellPriority}
                onSelectSchedule={() => undefined}
                onOpenOverlapList={() => undefined}
                onMoveSchedule={() => undefined}
              />
            )}
          </div>
        </div>
      )}
      {tagContextMenu && (
        <TagContextMenu
          tag={tagContextMenu.tag}
          x={tagContextMenu.x}
          y={tagContextMenu.y}
          onDelete={deleteTag}
          onClose={() => setTagContextMenu(null)}
        />
      )}
    </div>
  );
}

type TopBarProps = {
  periodControls: ReactNode;
  tools: ReactNode;
  updateBlocked: boolean;
  onUpdateBlocked: () => void;
  onWorkspaceRefresh: () => Promise<void>;
  role: UserRole;
  searchQuery: string;
  memberFilters: string[];
  scopeFilters: string[];
  statusFilters: string[];
  tagFilters: string[];
  members: string[];
  tags: Tag[];
  unreadCount: number;
  userName: string;
  groupId: string;
  groupMembers: string[];
  groupUsers: AuthUser[];
  groupMembersError: string;
  memberDisplayNames: Record<string, string>;
  onUpdateGroupMember: (userId: string, patch: Partial<Pick<AuthUser, "role">>) => void;
  onUpdateMemberDisplayName: (userId: string, displayName: string) => void;
  onRemoveGroupMember: (userId: string, memberName: string) => void;
  onGroupMembersRefresh: () => void;
  onOpenSetting: () => void;
  onOpenNotifications: () => void;
  onLogout: () => void;
  onSearchQueryChange: (query: string) => void;
  onMemberFiltersChange: (members: string[]) => void;
  onScopeFiltersChange: (scopes: string[]) => void;
  onStatusFiltersChange: (statuses: string[]) => void;
  onTagFiltersChange: (tags: string[]) => void;
  onCreateNew: () => void;
};

function TopBar({
  periodControls,
  tools,
  updateBlocked,
  onUpdateBlocked,
  onWorkspaceRefresh,
  role,
  searchQuery,
  memberFilters,
  scopeFilters,
  statusFilters,
  tagFilters,
  members,
  tags,
  unreadCount,
  userName,
  groupId,
  groupMembers,
  groupUsers,
  groupMembersError,
  memberDisplayNames,
  onUpdateGroupMember,
  onUpdateMemberDisplayName,
  onRemoveGroupMember,
  onGroupMembersRefresh,
  onOpenSetting,
  onOpenNotifications,
  onLogout,
  onSearchQueryChange,
  onMemberFiltersChange,
  onScopeFiltersChange,
  onStatusFiltersChange,
  onTagFiltersChange,
  onCreateNew,
}: TopBarProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountPanelOpen, setAccountPanelOpen] = useState(false);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [joinRequestLoading, setJoinRequestLoading] = useState(false);
  const [joinRequestMessage, setJoinRequestMessage] = useState("");
  const [editingMemberNameById, setEditingMemberNameById] = useState<Record<string, string>>({});
  const hasFilter = memberFilters.length > 0 || tagFilters.length > 0 || scopeFilters.length > 0 || statusFilters.length > 0;
  const userInitial = getUserInitial(userName);
  const pendingJoinRequests = joinRequests.filter((request) => request.status === "pending");

  useEffect(() => {
    if (isDesktopApp || role !== "Admin") return;
    void refreshJoinRequests();
  }, [role, groupId]);

  async function refreshJoinRequests() {
    setJoinRequestLoading(true);
    setJoinRequestMessage("");

    try {
      const payload = await getApiJson<{ joinRequests: JoinRequest[] }>(`/api/join-requests?groupId=${encodeURIComponent(groupId)}`);
      setJoinRequests(payload.joinRequests);
    } catch (error) {
      setJoinRequestMessage(error instanceof Error ? error.message : "承認待ちの一覧を読み込めませんでした");
    } finally {
      setJoinRequestLoading(false);
    }
  }

  async function approvePendingRequest(requestId: string) {
    setJoinRequestLoading(true);
    setJoinRequestMessage("");

    try {
      await postApiJson(`/api/join-requests/${requestId}/approve`);
      await refreshJoinRequests();
      onGroupMembersRefresh();
    } catch (error) {
      setJoinRequestMessage(error instanceof Error ? error.message : "承認に失敗しました");
    } finally {
      setJoinRequestLoading(false);
    }
  }

  return (
    <header className="topbar">
      <div className="masthead">
        <button className="icon-button mobile-menu-button" aria-label="メニュー" onClick={() => setMobileMenuOpen(true)}>
          <Menu size={18} />
        </button>
        <CalendarBrand />
        <div className="topbar-group masthead-actions">
          {!isDesktopApp && <button className="icon-button notification-button" aria-label="通知" title={unreadCount ? "未確認の変更 " + unreadCount + "件" : "通知"} onClick={onOpenNotifications}>
            <Bell size={18} />
            {unreadCount > 0 && <span className="notification-dot" />}
          </button>}
          <button className="secondary-button account-avatar-button" title="アカウント" aria-label="アカウント" onClick={() => setAccountPanelOpen(true)}>
            {isDesktopApp ? <><Users size={22} aria-hidden="true" /><span>アカウント</span></> : userInitial}
            {pendingJoinRequests.length > 0 && <span className="account-pending-badge">{pendingJoinRequests.length}</span>}
          </button>
          {tools}
          <button className="secondary-button masthead-settings" aria-label="設定" onClick={onOpenSetting}>
            <Settings size={22} aria-hidden="true" />
            <span>設定</span>
          </button>
          {isDesktopApp && <DesktopUpdateButton blocked={updateBlocked || accountPanelOpen || mobileMenuOpen} onBlocked={onUpdateBlocked} />}
        </div>
      </div>
      <div className="topbar-group topbar-primary-actions">
        {periodControls}
        <div className="search-root">
          <div className="search-box">
            <Search size={20} />
            <input value={searchQuery} aria-label="予定を検索" placeholder="予定を検索" onChange={(event) => onSearchQueryChange(event.target.value)} />
          </div>
        </div>
        <div className="filter-menu-root">
          <button aria-label="絞り込み" className={`secondary-button filter-button ${hasFilter ? "active-filter" : ""}`} aria-expanded={filterOpen} onClick={() => setFilterOpen((value) => !value)}>
            <Funnel size={20} />
            <span className="button-label">絞り込み</span>
          </button>
          {filterOpen && (
            <>
              <button className="panel-light-dismiss" aria-label="絞り込みの外側" tabIndex={-1} onClick={() => setFilterOpen(false)} />
              <div className="filter-popover">
                <div className="filter-popover-heading">
                  <strong>絞り込み</strong>
                  <button className="icon-button" type="button" aria-label="絞り込みを閉じる" onClick={() => setFilterOpen(false)}>×</button>
                </div>
                <div className="filter-field">
                  <span>メンバー</span>
                  <div className="filter-check-list">
                    {members.map((member) => (
                      <label className="filter-check-item" key={member}>
                        <input
                          type="checkbox"
                          checked={memberFilters.includes(member)}
                          onChange={() => onMemberFiltersChange(toggleListValue(memberFilters, member))}
                        />
                        <span>{member}</span>
                      </label>
                    ))}
                  </div>
                </div>
                {!isDesktopApp && <div className="filter-field">
                  <span>種別</span>
                  <div className="filter-check-list">
                    <label className="filter-check-item">
                      <input
                        type="checkbox"
                        checked={scopeFilters.includes("personal")}
                        onChange={() => onScopeFiltersChange(toggleListValue(scopeFilters, "personal"))}
                      />
                      <span>個人</span>
                    </label>
                    <label className="filter-check-item">
                      <input
                        type="checkbox"
                        checked={scopeFilters.includes("group")}
                        onChange={() => onScopeFiltersChange(toggleListValue(scopeFilters, "group"))}
                      />
                      <span>グループ</span>
                    </label>
                  </div>
                </div>}
                {!isDesktopApp && <div className="filter-field">
                  <span>状態</span>
                  <div className="filter-check-list">
                    <label className="filter-check-item">
                      <input
                        type="checkbox"
                        checked={statusFilters.includes("unread")}
                        onChange={() => onStatusFiltersChange(toggleListValue(statusFilters, "unread"))}
                      />
                      <span>未確認の予定</span>
                    </label>
                  </div>
                </div>}
                <div className="filter-field">
                  <span>分類</span>
                  <div className="filter-check-list">
                    {tags.map((tag) => (
                      <label className="filter-check-item" key={tag.id}>
                        <input
                          type="checkbox"
                          checked={tagFilters.includes(tag.color)}
                          onChange={() => onTagFiltersChange(toggleListValue(tagFilters, tag.color))}
                        />
                        <span className="tag-preview-dot" style={{ background: tag.color }} />
                        <span>{tag.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
        {(role === "Admin" || role === "User") && (
          <button className="primary-button" aria-label="予定を追加" onClick={onCreateNew}>
            <Plus size={20} />
            <span className="button-label">予定を追加</span>
          </button>
        )}
      </div>
      {accountPanelOpen && isDesktopApp && <LocalMembersPanel members={groupUsers} onRefresh={onWorkspaceRefresh} onClose={() => setAccountPanelOpen(false)} />}
      {accountPanelOpen && !isDesktopApp && (
        <>
          <button className="account-panel-overlay" aria-label="アカウントパネルを閉じる" onClick={() => setAccountPanelOpen(false)} />
          <aside className="account-panel">
            <div className="account-panel-header">
              <div className="account-avatar-large">{userInitial}</div>
              <div className="account-panel-user">
                <h2>{userName}</h2>
                <p>{role === "Admin" ? "管理者" : role === "User" ? "一般" : "ゲスト"}</p>
              </div>
              <button className="icon-button" aria-label="アカウントパネルを閉じる" onClick={() => setAccountPanelOpen(false)}>×</button>
            </div>
            <div className="account-panel-section">
              <h3>グループ</h3>
              <div className="account-info-row">
                <span>グループの参加コード</span>
                <strong>{groupId}</strong>
              </div>
              <div className="account-member-list">
                {groupUsers.length > 0 ? (
                  groupUsers.map((member) => {
                    const displayName = memberDisplayNames[member.id] ?? "";
                    const draftName = editingMemberNameById[member.id] ?? displayName;
                    const effectiveName = draftName.trim() || member.name;

                    return (
                      <div className="account-member-item editable" key={member.id}>
                        <span className="account-member-avatar">{getUserInitial(effectiveName)}</span>
                        <input
                          value={draftName}
                          placeholder={member.name}
                          aria-label={`${member.name}の表示名`}
                          onChange={(event) => setEditingMemberNameById((current) => ({ ...current, [member.id]: event.target.value }))}
                          onBlur={() => {
                            onUpdateMemberDisplayName(member.id, draftName);
                          }}
                        />
                        <select value={member.role} onChange={(event) => onUpdateGroupMember(member.id, { role: event.target.value as UserRole })}>
                          <option value="Admin">管理者</option>
                          <option value="User">一般</option>
                        </select>
                        <button className="icon-button" aria-label={`${member.name}を削除`} onClick={() => onRemoveGroupMember(member.id, member.name)}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })
                ) : groupMembers.length === 0 ? (
                  <div className="empty-state compact">{groupMembersError ? "メンバーを読み込めません" : "メンバーはいません"}</div>
                ) : (
                  groupMembers.map((member) => (
                    <div className="account-member-item" key={member}>
                      <span className="account-member-avatar">{getUserInitial(member)}</span>
                      <span>{member}</span>
                    </div>
                  ))
                )}
              </div>
              {groupMembersError && <p className="account-panel-message">{groupMembersError}</p>}
            </div>
            {role === "Admin" && (
              <div className="account-panel-section">
                <div className="account-section-title-row">
                  <h3>承認待ち</h3>
                  <button className="text-button" disabled={joinRequestLoading} onClick={refreshJoinRequests}>更新</button>
                </div>
                {joinRequestMessage && <p className="account-panel-message">{joinRequestMessage}</p>}
                {joinRequestLoading && pendingJoinRequests.length === 0 ? (
                  <div className="empty-state compact">読み込み中</div>
                ) : pendingJoinRequests.length === 0 ? (
                  <div className="empty-state compact">承認待ちはありません</div>
                ) : (
                  <div className="pending-request-list">
                    {pendingJoinRequests.map((request) => (
                      <div className="pending-request-item" key={request.id}>
                        <div className="pending-request-user">
                          <strong>{request.user?.name ?? "名前なし"}</strong>
                          <span>{request.user?.email ?? request.userId}</span>
                        </div>
                        <button className="secondary-button pending-approve-button" disabled={joinRequestLoading} onClick={() => approvePendingRequest(request.id)}>
                          <Check size={15} />
                          承認
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <button
              className="danger-button full-width-button logout-button"
              onClick={() => {
                setAccountPanelOpen(false);
                onLogout();
              }}
            >
              ログアウト
            </button>
          </aside>
        </>
      )}
      {mobileMenuOpen && (
        <>
          <button className="mobile-menu-overlay" aria-label="メニューを閉じる" onClick={() => setMobileMenuOpen(false)} />
          <aside className="mobile-action-drawer">
            <div className="mobile-action-header">
              <h2>操作</h2>
              <button className="icon-button" aria-label="メニューを閉じる" onClick={() => setMobileMenuOpen(false)}>×</button>
            </div>
            <label className="mobile-action-search">
              <Search size={20} />
              <input value={searchQuery} aria-label="予定を検索" placeholder="予定を検索" onChange={(event) => onSearchQueryChange(event.target.value)} />
            </label>
            <div className="mobile-action-section">
              <div className="mobile-action-section-title">
                <SlidersHorizontal size={16} />
                <span>絞り込み</span>
              </div>
              <div className="filter-field">
                <span>メンバー</span>
                <div className="filter-check-list">
                  {members.map((member) => (
                    <label className="filter-check-item" key={member}>
                      <input
                        type="checkbox"
                        checked={memberFilters.includes(member)}
                        onChange={() => onMemberFiltersChange(toggleListValue(memberFilters, member))}
                      />
                      <span>{member}</span>
                    </label>
                  ))}
                </div>
              </div>
              {!isDesktopApp && <div className="filter-field">
                <span>種別</span>
                <div className="filter-check-list">
                  <label className="filter-check-item">
                    <input
                      type="checkbox"
                      checked={scopeFilters.includes("personal")}
                      onChange={() => onScopeFiltersChange(toggleListValue(scopeFilters, "personal"))}
                    />
                    <span>個人</span>
                  </label>
                  <label className="filter-check-item">
                    <input
                      type="checkbox"
                      checked={scopeFilters.includes("group")}
                      onChange={() => onScopeFiltersChange(toggleListValue(scopeFilters, "group"))}
                    />
                    <span>グループ</span>
                  </label>
                </div>
              </div>}
              {!isDesktopApp && <div className="filter-field">
                <span>状態</span>
                <div className="filter-check-list">
                  <label className="filter-check-item">
                    <input
                      type="checkbox"
                      checked={statusFilters.includes("unread")}
                      onChange={() => onStatusFiltersChange(toggleListValue(statusFilters, "unread"))}
                    />
                    <span>未確認の予定</span>
                  </label>
                </div>
              </div>}
              <div className="filter-field">
                <span>分類</span>
                <div className="filter-check-list">
                  {tags.map((tag) => (
                    <label className="filter-check-item" key={tag.id}>
                      <input
                        type="checkbox"
                        checked={tagFilters.includes(tag.color)}
                        onChange={() => onTagFiltersChange(toggleListValue(tagFilters, tag.color))}
                      />
                      <span className="tag-preview-dot" style={{ background: tag.color }} />
                      <span>{tag.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mobile-action-buttons">
              <button
                className="secondary-button full-width-button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenSetting();
                }}
              >
                <Settings size={16} />
                設定
              </button>
              {(role === "Admin" || role === "User") && (
                <button
                  className="primary-button full-width-button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onCreateNew();
                  }}
                >
                  <Plus size={20} />
                  予定を追加
                </button>
              )}
            </div>
          </aside>
        </>
      )}
    </header>
  );
}

function getUserInitial(name: string) {
  const trimmedName = name.trim();
  return trimmedName.length > 0 ? trimmedName[0].toUpperCase() : "?";
}

function mergeMemberNames(...memberGroups: string[][]) {
  return [...new Set(memberGroups.flat().map((member) => member.trim()).filter(Boolean))];
}

function nextAnimationFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function downloadDataUrl(dataUrl: string, fileName: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function dataUrlToBase64(dataUrl: string) {
  return dataUrl.split(",")[1] ?? "";
}

function safeFileName(value: string) {
  return value.trim().replace(/[\\/:*?"<>|]/g, "_") || "member";
}

async function getApiJson<T>(path: string): Promise<T> {
  return requestApiJson<T>(path, { method: "GET" });
}

async function postApiJson<T>(path: string, body?: unknown): Promise<T> {
  return requestApiJson<T>(path, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function postApiJsonWithProgress<T>(path: string, body: unknown, onProgress: (progress: number) => void): Promise<T> {
  if (isDesktopApp) {
    onProgress(0);
    const result = await requestDesktop<T>("POST", path, body);
    onProgress(100);
    return result;
  }
  const apiBaseUrl = getApiBaseUrl();
  const authToken = getStoredAuthToken();
  const payload = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${apiBaseUrl}${path}`);
    request.setRequestHeader("Content-Type", "application/json");
    if (authToken) request.setRequestHeader("Authorization", `Bearer ${authToken}`);

    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, (event.loaded / event.total) * 100));
      }
    };

    request.onerror = () => reject(new Error(connectionMessage));
    request.onload = () => {
      let responsePayload: { error?: string } | T;
      try {
        responsePayload = JSON.parse(request.responseText || "{}") as { error?: string } | T;
      } catch {
        reject(new Error(requestMessage(null)));
        return;
      }

      if (request.status < 200 || request.status >= 300) {
        const errorMessage = typeof responsePayload === "object" && responsePayload && "error" in responsePayload
          ? requestMessage(responsePayload.error)
          : requestMessage(null);
        reject(new Error(errorMessage));
        return;
      }

      resolve(responsePayload as T);
    };

    request.send(payload);
  });
}

async function putApiJson<T>(path: string, body: unknown): Promise<T> {
  return requestApiJson<T>(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function patchApiJson<T>(path: string, body: unknown): Promise<T> {
  return requestApiJson<T>(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function deleteApiJson<T>(path: string): Promise<T> {
  return requestApiJson<T>(path, { method: "DELETE" });
}

async function postClientLog(payload: Record<string, unknown>) {
  try {
    await postApiJson("/api/client-logs", payload);
  } catch {
    // Logging must never interrupt the user flow.
  }
}

async function requestApiJson<T>(path: string, init: RequestInit): Promise<T> {
  if (isDesktopApp) return requestDesktop<T>(init.method ?? "GET", path, typeof init.body === "string" ? JSON.parse(init.body) : undefined);
  const apiBaseUrl = getApiBaseUrl();
  const authToken = getStoredAuthToken();
  const headers = new Headers(init.headers);
  if (authToken) headers.set("Authorization", `Bearer ${authToken}`);
  let response: Response;

  try {
    response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  } catch {
    throw new Error(connectionMessage);
  }

  const payload = await response.json().catch(() => { throw new Error(requestMessage(null)); });

  if (!response.ok) {
    throw new Error(requestMessage(payload?.error));
  }

  return payload as T;
}

function getStoredAuthToken() {
  const saved = localStorage.getItem(authStorageKey);
  if (!saved) return "";

  try {
    return (JSON.parse(saved) as AuthSession).token ?? "";
  } catch {
    return "";
  }
}

function getApiBaseUrl() {
  const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  if (viteEnv?.VITE_API_BASE_URL) return viteEnv.VITE_API_BASE_URL;

  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return `http://${window.location.hostname}:8787`;
  }

  return window.location.origin;
}

function readFileAsDataUrl(file: File, onProgress?: (progress: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(100, (event.loaded / event.total) * 100));
      }
    };
    reader.readAsDataURL(file);
  });
}

function stripMemoImageDataUrls(images: MemoImage[] | undefined) {
  return images?.map(({ dataUrl: _dataUrl, ...image }) => image);
}

function saveOfflineCache(groupId: string, schedules: Schedule[], trashSchedules: Schedule[], tags: Tag[]) {
  const today = new Date();
  const minDate = new Date(today);
  minDate.setFullYear(minDate.getFullYear() - 1);
  const maxDate = new Date(today);
  maxDate.setFullYear(maxDate.getFullYear() + 2);
  const minKey = toDateKey(minDate);
  const maxKey = toDateKey(maxDate);
  const inRange = (schedule: Schedule) => schedule.groupId === groupId && schedule.date <= maxKey && (schedule.endDate ?? schedule.date) >= minKey;
  localStorage.setItem(getOfflineStorageKey(groupId), JSON.stringify({
    savedAt: new Date().toISOString(),
    schedules: schedules.filter(inRange),
    trashSchedules: trashSchedules.filter(inRange),
    tags,
  }));
}

function loadOfflineCache(groupId: string): { schedules: Schedule[]; trashSchedules: Schedule[]; tags: Tag[] } | null {
  const saved = localStorage.getItem(getOfflineStorageKey(groupId));
  if (!saved) return null;

  try {
    const cache = JSON.parse(saved) as { schedules: Schedule[]; trashSchedules: Schedule[]; tags: Tag[] };
    return {
      ...cache,
      schedules: cache.schedules.filter((schedule) => schedule.groupId === groupId),
      trashSchedules: cache.trashSchedules.filter((schedule) => schedule.groupId === groupId),
    };
  } catch {
    return null;
  }
}

function getOfflineStorageKey(groupId: string) {
  return `${offlineStorageKey}:${groupId}`;
}

function clearCalendarLocalCache() {
  const exactKeys = new Set([storageKey, trashStorageKey, tagStorageKey, offlineStorageKey]);
  Object.keys(localStorage).forEach((key) => {
    if (exactKeys.has(key) || key.startsWith(`${offlineStorageKey}:`)) {
      localStorage.removeItem(key);
    }
  });
}

function mergeLatestSchedules(serverSchedules: Schedule[], cachedSchedules: Schedule[]) {
  const merged = new Map<string, Schedule>();
  serverSchedules.forEach((schedule) => merged.set(schedule.id, schedule));
  cachedSchedules.forEach((schedule) => {
    const current = merged.get(schedule.id);
    if (!current || getScheduleSavedAt(schedule) > getScheduleSavedAt(current)) {
      merged.set(schedule.id, schedule);
    }
  });

  return [...merged.values()].sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
}

function getScheduleSavedAt(schedule: Schedule) {
  return Date.parse(schedule.updatedAt ?? schedule.createdAt ?? "1970-01-01T00:00:00.000Z");
}

function getCalendarExportBaseName(viewMode: CalendarViewMode, anchorDate: Date) {
  if (viewMode === "month") {
    return `${anchorDate.getFullYear()}-${String(anchorDate.getMonth() + 1).padStart(2, "0")}`;
  }

  if (viewMode === "week") {
    const week = getWeekDays(anchorDate);
    const start = week[0];
    const end = week[week.length - 1];
    return `${start.getMonth() + 1}月${start.getDate()}日-${end.getMonth() + 1}月${end.getDate()}日`;
  }

  return toDateKey(anchorDate);
}

function NotificationPanel({
  unreadSchedules,
  confirmedSchedules,
  onSelectSchedule,
  onMarkAsRead,
}: {
  unreadSchedules: Schedule[];
  confirmedSchedules: Schedule[];
  onSelectSchedule: (schedule: Schedule) => void;
  onMarkAsRead: (schedule: Schedule) => void;
}) {
  const [confirmedOpen, setConfirmedOpen] = useState(false);

  return (
    <aside className="notification-panel">
      <h2>通知</h2>
      <p>{unreadSchedules.length}件の変更をまだ確認していません</p>
      {unreadSchedules.length === 0 ? (
        <div className="empty-state">通知はありません</div>
      ) : (
        unreadSchedules.map((schedule) => (
          <div className="notification-item" key={schedule.id}>
            <button className="overlap-item" onClick={() => onSelectSchedule(schedule)}>
              <span>{schedule.date} {schedule.startTime}</span>
              <strong>{schedule.siteName}</strong>
              <small>{schedule.members.join("、") || "メンバー未指定"}</small>
            </button>
            <button className="text-button" onClick={() => onMarkAsRead(schedule)}>確認済み</button>
          </div>
        ))
      )}
      <button className="text-button notification-confirmed-toggle" onClick={() => setConfirmedOpen((value) => !value)}>
        確認した予定の一覧を{confirmedOpen ? "閉じる" : "開く"} ({confirmedSchedules.length})
      </button>
      {confirmedOpen && (
        <div className="notification-confirmed-list">
          {confirmedSchedules.length === 0 ? (
            <div className="empty-state compact">確認済みはありません</div>
          ) : (
            confirmedSchedules.map((schedule) => (
              <button className="overlap-item" key={schedule.id} onClick={() => onSelectSchedule(schedule)}>
                <span>{schedule.date} {schedule.startTime}</span>
                <strong>{schedule.siteName}</strong>
                <small>{schedule.members.join("、") || "メンバー未指定"}</small>
              </button>
            ))
          )}
        </div>
      )}
    </aside>
  );
}

function SearchResultPanel({
  schedules,
  sort,
  onSortChange,
  onSelectSchedule,
  onClear,
}: {
  schedules: Schedule[];
  sort: SearchSort;
  onSortChange: (sort: SearchSort) => void;
  onSelectSchedule: (schedule: Schedule) => void;
  onClear: () => void;
}) {
  const sortedSchedules = [...schedules].sort((a, b) => {
    if (sort === "dateDesc") return `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`);
    if (sort === "updatedDesc") return (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");
    if (sort === "siteName") return a.siteName.localeCompare(b.siteName, "ja");
    return `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`);
  });

  return (
    <aside className="search-result-panel">
      <div className="search-result-head">
        <div>
          <strong>検索結果</strong>
          <span>{sortedSchedules.length}件</span>
        </div>
        <select className="search-sort-select" value={sort} onChange={(event) => onSortChange(event.target.value as SearchSort)}>
          <option value="dateAsc">日時が早い順</option>
          <option value="dateDesc">日時が遅い順</option>
          <option value="updatedDesc">最近更新した順</option>
          <option value="siteName">現場名順</option>
        </select>
        <button className="text-button" onClick={onClear}>検索を解除</button>
      </div>
      {sortedSchedules.length === 0 ? (
        <div className="empty-state compact">該当する予定はありません</div>
      ) : (
        <div className="search-result-list">
          {sortedSchedules.map((schedule) => (
            <button className="search-result-item" key={schedule.id} onClick={() => onSelectSchedule(schedule)}>
              <span>{formatScheduleDateRange(schedule)} {schedule.startTime} ~ {schedule.endTime}</span>
              <strong>{schedule.siteName}</strong>
              <small>{schedule.members.join("、") || "メンバー未指定"}</small>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}

function TagContextMenu({
  tag,
  x,
  y,
  onDelete,
  onClose,
}: {
  tag: Tag;
  x: number;
  y: number;
  onDelete: (tag: Tag) => void;
  onClose: () => void;
}) {
  return (
    <>
      <button className="context-menu-backdrop" aria-label="分類メニューを閉じる" onClick={onClose} />
      <div className="tag-context-menu" style={{ left: x, top: y }}>
        <div className="tag-context-title">
          <span className="tag-preview-dot" style={{ background: tag.color }} />
          <strong>{tag.name}</strong>
        </div>
        <button className="danger-button" onClick={() => onDelete(tag)}>
          <Trash2 size={15} />
          削除
        </button>
      </div>
    </>
  );
}

function CalendarCapturePanel({
  viewMode,
  anchorDate,
  role,
  target,
  format,
  memberCount,
  members,
  selectedMemberIds,
  loading,
  hasBaseline,
  includeComparison,
  onIncludeComparisonChange,
  previewData,
  previewStatus,
  previewError,
  previewMembers,
  previewMemberId,
  onPreviewMemberChange,
  onPreviewRetry,
  onTargetChange,
  onFormatChange,
  onSelectedMembersChange,
  onDownload,
  onClose,
}: {
  viewMode: CalendarViewMode;
  anchorDate: Date;
  role: UserRole;
  target: CaptureTarget;
  format: CaptureFormat;
  memberCount: number;
  members: AuthUser[];
  selectedMemberIds: string[];
  loading: boolean;
  hasBaseline: boolean;
  includeComparison: boolean;
  onIncludeComparisonChange: (value: boolean) => void;
  previewData: CapturePreviewData | null;
  previewStatus: "loading" | "ready" | "error" | "empty";
  previewError?: string;
  previewMembers: AuthUser[];
  previewMemberId: string;
  onPreviewMemberChange: (id: string) => void;
  onPreviewRetry: () => void;
  onTargetChange: (target: CaptureTarget) => void;
  onFormatChange: (format: CaptureFormat) => void;
  onSelectedMembersChange: (memberIds: string[]) => void;
  onDownload: () => void;
  onClose: () => void;
}) {
  const selectedCount = target === "members" ? selectedMemberIds.length : memberCount;
  const saveLabel = format === "xlsx" ? "Excelを保存" : target === "members" && selectedCount > 1 ? "まとめて保存" : "画像を保存";
  const monthLabel = `${anchorDate.getFullYear()}年${anchorDate.getMonth() + 1}月`;

  return (
    <>
      <button className="capture-panel-overlay" aria-label="保存画面を閉じる" disabled={loading} onClick={onClose} />
      <aside className="capture-panel" role="dialog" aria-modal="true" aria-label="画像・Excelで保存">
        <div className="drawer-header">
          <h2>画像・Excelで保存</h2>
          <button className="icon-button" aria-label="保存画面を閉じる" disabled={loading} onClick={onClose}>×</button>
        </div>
        <div className="capture-panel-body">
          <div className="capture-preview-box">
            <CalendarExportPreview data={previewData} status={previewStatus} error={previewError} members={previewMembers} memberId={previewMemberId} disabled={loading} onMemberChange={onPreviewMemberChange} onRetry={onPreviewRetry} />
          </div>
          <div className="capture-options" aria-label="保存の設定">
            {hasBaseline && <label className="comparison-toggle"><input type="checkbox" checked={includeComparison} disabled={loading} onChange={(event) => onIncludeComparisonChange(event.target.checked)} />変更点を色分けして保存</label>}
            <div className="capture-option-grid">
              <label className="field">
                <span>保存形式</span>
                <select aria-label="保存形式" value={format} disabled={loading} onChange={(event) => onFormatChange(event.target.value as CaptureFormat)}>
                  <option value="png">画像（PNG）</option>
                  <option value="xlsx">Excel（表）</option>
                </select>
              </label>
              <label className="field">
                <span>{format === "xlsx" ? "対象月" : "画像の大きさ"}</span>
                {format === "xlsx" ? <input aria-label="Excelの対象月" value={monthLabel} readOnly /> : <select value="fhd" disabled><option value="fhd">横1920 × 縦1080</option></select>}
              </label>
              <label className="field">
                <span>保存する範囲</span>
                <select aria-label="保存する範囲" value={target} disabled={loading} onChange={(event) => onTargetChange(event.target.value as CaptureTarget)}>
                  <option value="current">{format === "xlsx" ? "現在の絞り込み" : "現在の表示"}</option>
                  {role === "Admin" && <option value="members">{format === "xlsx" ? "メンバーを選択" : "メンバーごと"}</option>}
                </select>
              </label>
              <label className="field">
                <span>表示の単位</span>
                <select value={format === "xlsx" ? "month" : viewMode} disabled>
                  <option value="month">月表示</option>
                  <option value="week">週表示</option>
                  <option value="day">日表示</option>
                </select>
              </label>
              {format === "png" && <label className="field">
                <span>背景</span>
                <select value="white" disabled>
                  <option value="white">白背景</option>
                </select>
              </label>}
            </div>
            {target === "members" && (
              <div className="capture-member-select">
                <div className="capture-member-select-head">
                  <strong>{format === "xlsx" ? "保存するメンバー" : "メンバーごとに保存"}</strong>
                  <button type="button" className="text-button" disabled={loading} onClick={() => onSelectedMembersChange(members.map((member) => member.id))}>全員</button>
                </div>
                <div className="capture-member-list">
                  {members.map((member) => (
                    <label className="filter-check-item" key={member.id}>
                      <input
                        type="checkbox"
                        disabled={loading}
                        checked={selectedMemberIds.includes(member.id)}
                        onChange={() => onSelectedMembersChange(toggleListValue(selectedMemberIds, member.id))}
                      />
                      <span>{member.name}</span>
                    </label>
                  ))}
                </div>
                <p className="capture-panel-note">
                  {format === "xlsx" ? `${selectedCount}人 / Excel 1ファイル / 3シート` : selectedCount > 1
                    ? `${selectedCount}人分の画像を1つのファイル（ZIP）にまとめます。`
                    : `${selectedCount}人分の画像を保存します。`}
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="capture-panel-actions">
            {isDesktopApp && <QuickShare key={[target,format,previewMemberId,selectedMemberIds.join(","),includeComparison].join(":")}
              members={target === "members" ? members.filter(m => selectedMemberIds.includes(m.id)) : members}
              individualImages={target === "members" && format === "png" && selectedCount > 1}
              scope={target === "current" ? "確認画面に表示中の予定全体" : format === "png" ? "選んだ人の画像" : "選んだ" + selectedCount + "人分をまとめたExcel"}
              period={getCalendarExportBaseName(format === "xlsx" ? "month" : viewMode, anchorDate)}
              disabled={loading || previewStatus !== "ready"}
              prepare={async () => {
                if (!previewData || !window.calendarDesktop) throw new Error();
                const bytes = previewData.format === "png"
                  ? Uint8Array.from(atob(dataUrlToBase64(previewData.dataUrl)), c => c.charCodeAt(0))
                  : new Uint8Array(await previewData.workbook.xlsx.writeBuffer());
                await window.calendarDesktop.prepareShare({format: previewData.format, bytes, period: getCalendarExportBaseName(format === "xlsx" ? "month" : viewMode, anchorDate)});
              }}
            />}
          <button className="secondary-button" disabled={loading} onClick={onClose}>閉じる</button>
          <button className="primary-button" disabled={loading || previewStatus !== "ready" || (target === "members" && selectedCount === 0)} onClick={onDownload}>
            <Download size={16} />
            {loading ? format === "xlsx" ? "Excelを作成中" : "画像を作成中" : saveLabel}
          </button>
        </div>
      </aside>
    </>
  );
}

function getViewModeLabel(viewMode: CalendarViewMode) {
  if (viewMode === "month") return "月表示";
  if (viewMode === "week") return "週表示";
  return "日表示";
}

function loadTaskCellPriority() {
  const saved = localStorage.getItem(taskCellPriorityStorageKey);
  if (!saved) return defaultTaskCellPriority;

  try {
    return normalizeTaskCellPriority(JSON.parse(saved));
  } catch {
    return defaultTaskCellPriority;
  }
}

function normalizeTaskCellPriority(value: unknown) {
  if (!Array.isArray(value)) return defaultTaskCellPriority;

  const priorityById = new Map(defaultTaskCellPriority.map((item) => [item.id, item]));
  const orderedItems: TaskCellPriorityItem[] = [];

  for (const item of value) {
    const id = typeof item === "string" ? item : item?.id;
    const priorityItem = priorityById.get(id);
    if (!priorityItem || orderedItems.some((current) => current.id === priorityItem.id)) continue;
    orderedItems.push(priorityItem);
  }

  return [
    ...orderedItems,
    ...defaultTaskCellPriority.filter((item) => !orderedItems.some((current) => current.id === item.id)),
  ];
}

function SettingHelp({ label, children }: { label: string; children: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const tip = root.current?.querySelector<HTMLElement>('[role="tooltip"]');
    if (!tip) return;
    const place = () => {
      const anchor = tip.offsetParent?.getBoundingClientRect();
      if (anchor) tip.classList.toggle("below", anchor.top < tip.offsetHeight + 8);
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <span ref={root} className="setting-help"
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setOpen(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") setOpen(false); }}>
      <button type="button" aria-label={label + "の説明"} aria-describedby={id}
        onFocus={(event) => { if (event.target.matches(":focus-visible")) setOpen(true); }}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          const mouse = event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === "mouse";
          setOpen(mouse || !open);
        }}>
        <span aria-hidden="true">?</span>
      </button>
      <span id={id} role="tooltip" hidden={!open}>{children}</span>
    </span>
  );
}

const guideKey = "calender-guide-version";

function SettingDrawer({
  open,
  tags,
  taskCellPriority,
  trashSchedules,
  captureLoading,
  onOpenCapturePanel,
  onTaskCellPriorityChange,
  onTaskCellPriorityReset,
  onAddTag,
  onUpdateTag,
  onRestoreSchedule,
  onOpenTagContextMenu,
  onClearLocalCache,
  onClose,
}: {
  open: boolean;
  tags: Tag[];
  taskCellPriority: TaskCellPriorityItem[];
  trashSchedules: Schedule[];
  captureLoading: boolean;
  onOpenCapturePanel: () => void;
  onTaskCellPriorityChange: (priority: TaskCellPriorityItem[]) => void;
  onTaskCellPriorityReset: () => void;
  onAddTag: () => void;
  onUpdateTag: (tagId: string, patch: Partial<Tag>) => void;
  onRestoreSchedule: (schedule: Schedule) => void;
  onOpenTagContextMenu: (tag: Tag, x: number, y: number) => void;
  onClearLocalCache: () => void;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(() => {
    const saved = Number(localStorage.getItem("calendar-scale"));
    return saved >= 70 && saved <= 150 && saved % 10 === 0 ? saved : 100;
  });
  useLayoutEffect(() => {
    if (window.calendarDesktop) window.calendarDesktop.setScale(scale);
    else {
      const root = document.documentElement;
      root.style.setProperty("--ui-scale", String(scale / 100));
      root.style.zoom = String(scale / 100);
    }
    localStorage.setItem("calendar-scale", String(scale));
  }, [scale]);
  const [seenVersion, setSeenVersion] = useState(() => localStorage.getItem(guideKey));
  const [showGuide, setShowGuide] = useState(seenVersion !== version);

  function closeGuide() {
    setShowGuide(false);
    setSeenVersion(version);
    localStorage.setItem(guideKey, version);
  }

  const [draggedPriorityIndex, setDraggedPriorityIndex] = useState<number | null>(null);

  function movePriorityItem(fromIndex: number, toIndex: number) {
    if (fromIndex === toIndex) return;
    const next = [...taskCellPriority];
    const [item] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, item);
    onTaskCellPriorityChange(next);
  }

  return (
    <>
      {showGuide && <WelcomeGuide version={version} updated={!!seenVersion && seenVersion !== version} onClose={closeGuide} />}
      {open && <button className="drawer-overlay" aria-label="設定パネルの外側" tabIndex={-1} onClick={onClose} />}
      <aside className={`setting-drawer ${open ? "open" : ""}`} inert={!open}>
        <div className="drawer-header">
          <h2>設定</h2>
          <button className="icon-button" aria-label="設定を閉じる" onClick={onClose}>×</button>
        </div>
        <div className="scale-buttons" role="group" aria-label="表示倍率">
          <strong>表示倍率</strong>
          <button className="icon-button" aria-label="縮小" disabled={scale <= 70} onClick={() => setScale(scale - 10)}>−</button>
          <button className="secondary-button" aria-label="100%に戻す" title="100%に戻す" onClick={() => setScale(100)}>{scale}%</button>
          <button className="icon-button" aria-label="拡大" disabled={scale >= 150} onClick={() => setScale(scale + 10)}>＋</button>
        </div>
        <button className="secondary-button full-width-button guide-replay" onClick={() => setShowGuide(true)}>
          新機能と使い方を見る
        </button>
        <button className="secondary-button full-width-button" disabled={captureLoading} onClick={onOpenCapturePanel}>
          <Download size={16} />
          画像・Excelで保存
        </button>
        <div className="field">
          <div className="field-label-row help-anchor">
            <span className="help-label">予定に表示する項目
              <SettingHelp label="予定に表示する項目">上にある項目から優先して表示します。項目を押したまま上下に動かすと、順番を変えられます。</SettingHelp>
            </span>
            <button className="secondary-button compact-reset-button" type="button" onClick={onTaskCellPriorityReset}>
              <RotateCcw size={14} />
              元の順に戻す
            </button>
          </div>
          <div className="priority-sort-list">
            {taskCellPriority.map((item, index) => (
              <button
                type="button"
                className={`priority-sort-item ${draggedPriorityIndex === index ? "dragging" : ""}`}
                draggable
                key={item.id}
                onDragStart={(event) => {
                  setDraggedPriorityIndex(index);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", item.id);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (draggedPriorityIndex !== null) movePriorityItem(draggedPriorityIndex, index);
                  setDraggedPriorityIndex(null);
                }}
                onDragEnd={() => setDraggedPriorityIndex(null)}
              >
                <GripVertical size={16} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="settings-section">
          <div className="settings-section-head">
            <h3>予定の色分け</h3>
            <button className="secondary-button" onClick={onAddTag}>
              <Plus size={20} />
              分類を追加
            </button>
          </div>
          {tags.map((tag) => (
            <div
              className="tag-editor-row"
              key={tag.id}
              onContextMenu={(event) => {
                event.preventDefault();
                onOpenTagContextMenu(tag, event.clientX, event.clientY);
              }}
            >
              <input
                className="tag-color-input"
                type="color"
                value={tag.color}
                aria-label={`${tag.name}の色`}
                onChange={(event) => onUpdateTag(tag.id, { color: event.target.value })}
              />
              <input
                value={tag.name}
                aria-label="分類名"
                onChange={(event) => onUpdateTag(tag.id, { name: event.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="settings-section">
          <div className="settings-section-head">
            <h3>ごみ箱</h3>
            <span className="settings-count-label">{trashSchedules.length}件</span>
          </div>
          {trashSchedules.length === 0 ? (
            <div className="empty-state compact">ごみ箱は空です</div>
          ) : (
            <div className="settings-trash-list">
              {trashSchedules.map((schedule) => (
                <div className="settings-trash-item" key={schedule.id}>
                  <div>
                    <span>{formatScheduleDateRange(schedule)} {schedule.startTime} ~ {schedule.endTime}</span>
                    <strong>{schedule.siteName}</strong>
                    <small>{schedule.members.join("、") || "メンバー未指定"}</small>
                  </div>
                  <button className="secondary-button" onClick={() => onRestoreSchedule(schedule)}>元に戻す</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <a
          className="secondary-button full-width-button settings-feedback-button"
          href="https://docs.google.com/forms/d/e/1FAIpQLSev-5o-KVLQozWM4YsMc2xovEIXbj5O4W8vWqHUKA2MKoMV4w/viewform"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="ご意見・不具合の報告（Googleフォームを別画面で開く）"
        >
          <MessageSquare size={16} aria-hidden="true" />
          ご意見・不具合の報告
          <ExternalLink size={15} aria-hidden="true" />
        </a>
        {!isDesktopApp && <div className="settings-section">
          <h3 className="help-label help-anchor">キャッシュ
              <SettingHelp label="キャッシュ">インターネットにつながらないときも予定を見られるように、予定やごみ箱の中身、分類をこの端末に一時保存しています。削除すると、次に接続するまで予定を見られません。</SettingHelp>
            </h3>
          <button className="secondary-button full-width-button settings-cache-button" onClick={onClearLocalCache}>
            キャッシュを削除
          </button>
        </div>}
      </aside>
    </>
  );
}

function filterSchedulesByUi(
  schedules: Schedule[],
  role: UserRole,
  currentUserId: string,
  currentUserName: string,
  currentGroupId: string,
  searchQuery: string,
  memberFilters: string[],
  tagFilters: string[],
  scopeFilters: string[],
  statusFilters: string[],
) {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  return schedules.filter((schedule) => {
    if (schedule.groupId !== currentGroupId) return false;
    const scheduleMemberIds = schedule.memberIds ?? [];
    if (role === "User" && !scheduleMemberIds.includes(currentUserId) && !schedule.members.includes(currentUserName) && !schedule.isPersonal) return false;
    if (role === "Guest" && !scheduleMemberIds.includes(currentUserId) && !schedule.members.includes(currentUserName)) return false;
    if (memberFilters.length > 0 && !memberFilters.some((member) => scheduleMemberIds.includes(member) || schedule.members.includes(member))) return false;
    if (tagFilters.length > 0 && !tagFilters.some((tagColor) => getScheduleTagColors(schedule).includes(tagColor))) return false;
    if (scopeFilters.length > 0) {
      const scheduleScope = schedule.isPersonal ? "personal" : "group";
      if (!scopeFilters.includes(scheduleScope)) return false;
    }
    if (statusFilters.includes("unread") && ((schedule.readByUserIds ?? []).includes(currentUserId) || schedule.readBy.includes(currentUserName))) return false;
    if (!normalizedQuery) return true;

    return [
      schedule.siteName,
      schedule.content,
      schedule.date,
      schedule.endDate,
      schedule.startTime,
      schedule.endTime,
      schedule.members.join(" "),
      schedule.contractor,
      schedule.address,
      schedule.memo,
      schedule.memoImages?.map((image) => image.name).join(" "),
    ]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
  });
}

function toggleListValue(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((item) => item !== value)
    : [...values, value];
}

function getDefaultScheduleTimeRange(date: Date) {
  const currentMinutes = date.getHours() * 60 + date.getMinutes();
  const nextHourMinutes = Math.floor(currentMinutes / 60 + 1) * 60;
  const startMinutes = nextHourMinutes >= 1440 ? 0 : nextHourMinutes;
  const endMinutes = startMinutes + 60;

  return {
    startTime: minutesToTime(startMinutes),
    endTime: minutesToTime(endMinutes % 1440),
    endDayOffset: Math.floor(endMinutes / 1440),
  };
}

function getScheduleDurationMinutes(schedule: Schedule) {
  const startDate = dateKeyToDate(schedule.date);
  const endDate = dateKeyToDate(schedule.endDate ?? schedule.date);
  const dayDiff = Math.max(0, Math.round((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)));
  const startMinutes = timeStringToMinutes(schedule.startTime);
  const endMinutes = timeStringToMinutes(schedule.endTime);
  return Math.max(30, dayDiff * 1440 + endMinutes - startMinutes);
}

function timeStringToMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function addDaysToDateKey(dateKey: string, days: number) {
  const date = dateKeyToDate(dateKey);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

function dateKeyToDate(dateKey: string) {
  return new Date(`${dateKey}T00:00:00`);
}

function createScheduleId() {
  return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getScheduleTagColors(schedule: Schedule) {
  return schedule.tagColors?.length ? schedule.tagColors : [schedule.tagColor];
}

function normalizeScheduleDateRange(schedule: Schedule): Schedule {
  const normalized = {
    ...schedule,
    endDate: schedule.endDate ?? schedule.date,
    startTime: normalizeTimeString(schedule.startTime),
    endTime: normalizeTimeString(schedule.endTime),
  };

  if (normalized.endDate < normalized.date) {
    return { ...normalized, endDate: normalized.date, endTime: normalized.startTime };
  }

  if (normalized.endDate === normalized.date && timeStringToMinutes(normalized.endTime) < timeStringToMinutes(normalized.startTime)) {
    return { ...normalized, endTime: normalized.startTime };
  }

  return normalized;
}

function normalizeTimeString(time: string) {
  const [rawHour, rawMinute] = time.split(":").map(Number);
  const hour = Math.min(23, Math.max(0, Number.isFinite(rawHour) ? rawHour : 0));
  const minute = Math.min(59, Math.max(0, Number.isFinite(rawMinute) ? rawMinute : 0));
  return `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
}

function formatScheduleDateRange(schedule: Schedule) {
  const endDate = schedule.endDate ?? schedule.date;
  return schedule.date === endDate ? schedule.date : `${schedule.date} ~ ${endDate}`;
}

function removeTagFromSchedule(schedule: Schedule, color: string): Schedule {
  const nextColors = getScheduleTagColors(schedule).filter((tagColor) => tagColor !== color);
  return {
    ...schedule,
    tagColors: nextColors,
    tagColor: nextColors[0] ?? "#3b82f6",
  };
}

function uniqueStrings(values: string[]) {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort((left, right) => left.localeCompare(right, "ja"));
}

function readMemberDisplayNameStore() {
  const saved = localStorage.getItem(memberDisplayNameStorageKey);
  if (!saved) return {} as Record<string, Record<string, string>>;

  try {
    return JSON.parse(saved) as Record<string, Record<string, string>>;
  } catch {
    return {};
  }
}

function useCurrentTime() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const updateNow = () => setNow(new Date());
    const intervalId = window.setInterval(updateNow, 60 * 1000);
    updateNow();

    return () => window.clearInterval(intervalId);
  }, []);

  return now;
}

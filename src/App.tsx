import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FlaskConical,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Tag,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  adjustReagentQuantity,
  createReagent,
  createReagentsBulk,
  deleteReagent,
  fetchP2pCatalog,
  fetchReagents,
  getApiBaseUrl,
  updateReagent,
} from './reagentService';
import { exportReagentsToExcel } from './csvImport';
import {
  CATEGORIES,
  exportReagentsToCsv,
  formatBrandCatalog,
  formatConcentration,
  formatQuantity,
  formatShortTimestamp,
  getExpiryInfo,
  getStorageBadgeClass,
  LDM_P2P_URL,
  STORAGE_CONDITIONS,
  type P2pCatalogItem,
  type QuickStatusFilter,
  type Reagent,
  type ReagentCategory,
  type ReagentFormInput,
  type SortKey,
  type StorageCondition,
} from './types';
import { ReagentModal } from './components/ReagentModal';
import { LabelModal } from './components/LabelModal';
import { CsvImportModal } from './components/CsvImportModal';

const ACTOR_NAME_STORAGE_KEY = 'ldm_stock_actor_name_v1';

export default function App() {
  const [actorName, setActorName] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTOR_NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [reagents, setReagents] = useState<Reagent[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [p2pCatalog, setP2pCatalog] = useState<P2pCatalogItem[]>([]);
  const [p2pLoading, setP2pLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<
    ReagentCategory | 'ALL'
  >('ALL');
  const [selectedStorage, setSelectedStorage] = useState<
    StorageCondition | 'ALL'
  >('ALL');
  const [quickStatus, setQuickStatus] = useState<QuickStatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingReagent, setEditingReagent] = useState<Reagent | null>(null);
  const [labelReagent, setLabelReagent] = useState<Reagent | null>(null);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyQtyId, setBusyQtyId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  }, []);

  const loadReagents = useCallback(async (silent = false) => {
    if (!silent) setLoadingList(true);
    try {
      const items = await fetchReagents();
      setReagents(items);
      setDataError(null);
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : '시약 목록을 불러오는 중 오류가 발생했습니다.'
      );
    } finally {
      if (!silent) setLoadingList(false);
    }
  }, []);

  const loadP2pCatalog = useCallback(
    async (forceRefresh = false) => {
      setP2pLoading(true);
      try {
        const res = await fetchP2pCatalog(forceRefresh);
        setP2pCatalog(res.items || []);
        if (forceRefresh) {
          showToast(
            `구매주문관리(LDM-P2P) ${res.items.length}개 품목을 최신화했습니다.`
          );
        }
      } catch {
        if (forceRefresh) {
          showToast('구매주문관리 시트를 불러오지 못했습니다.');
        }
      } finally {
        setP2pLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void loadReagents(false);
    void loadP2pCatalog(false);
  }, [loadReagents, loadP2pCatalog]);

  // Live SSE sync + tab focus refresh so all lab members see edits immediately
  useEffect(() => {
    let eventSource: EventSource | null = null;
    try {
      eventSource = new EventSource(`${getApiBaseUrl()}/api/events`);
      eventSource.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (
            msg.type === 'created' ||
            msg.type === 'updated' ||
            msg.type === 'deleted'
          ) {
            void loadReagents(true);
          }
        } catch {
          // ignore keepalive/malformed frames
        }
      };
    } catch {
      // fallback to window focus refresh
    }

    const onFocus = () => {
      void loadReagents(true);
    };
    window.addEventListener('focus', onFocus);

    return () => {
      eventSource?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, [loadReagents]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !modalOpen &&
        !labelReagent &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, labelReagent]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportMenuOpen]);

  const handleActorNameChange = (value: string) => {
    const trimmed = value.slice(0, 40);
    setActorName(trimmed);
    try {
      localStorage.setItem(ACTOR_NAME_STORAGE_KEY, trimmed);
    } catch {
      // ignore storage errors
    }
  };

  const openCreateModal = () => {
    setEditingReagent(null);
    setModalOpen(true);
    if (p2pCatalog.length === 0 && !p2pLoading) {
      void loadP2pCatalog(false);
    }
  };

  const openEditModal = (reagent: Reagent) => {
    setEditingReagent(reagent);
    setModalOpen(true);
  };

  const handleSaveReagent = async (input: ReagentFormInput) => {
    setSaving(true);
    setDataError(null);
    const effectiveActor = actorName.trim() || '랩원';
    try {
      if (editingReagent) {
        const updated = await updateReagent(
          editingReagent.id,
          input,
          effectiveActor
        );
        setReagents((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item))
        );
        setModalOpen(false);
        showToast(`${updated.labelId} 정보가 수정되었습니다.`);
      } else {
        const created = await createReagent(input, effectiveActor);
        setReagents((prev) => [
          created,
          ...prev.filter((item) => item.id !== created.id),
        ]);
        setModalOpen(false);
        showToast(`새 시약이 ${created.labelId} 라벨로 등록되었습니다.`);
      }
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleBulkImport = async (inputs: ReagentFormInput[]) => {
    setImportingCsv(true);
    setDataError(null);
    const effectiveActor = actorName.trim() || '랩원';
    try {
      const created = await createReagentsBulk(inputs, effectiveActor);
      setCsvModalOpen(false);
      await loadReagents(true);
      showToast(
        `${created.length}건의 시약이 자동 ID와 함께 일괄 등록되었습니다.`
      );
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'CSV 일괄 등록 중 오류가 발생했습니다.'
      );
    } finally {
      setImportingCsv(false);
    }
  };

  const handleDeleteReagent = async (reagent: Reagent) => {
    setSaving(true);
    setDataError(null);
    try {
      await deleteReagent(reagent.id);
      setReagents((prev) => prev.filter((item) => item.id !== reagent.id));
      setModalOpen(false);
      showToast(`${reagent.labelId} (${reagent.name}) 항목이 삭제되었습니다.`);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : '삭제 중 오류가 발생했습니다.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleQuickQty = async (reagent: Reagent, delta: number) => {
    setBusyQtyId(reagent.id);
    const effectiveActor = actorName.trim() || '랩원';
    try {
      const updated = await adjustReagentQuantity(
        reagent.id,
        delta,
        effectiveActor
      );
      setReagents((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : '수량 변경 중 오류가 발생했습니다.'
      );
    } finally {
      setBusyQtyId(null);
    }
  };

  const handleCopyId = async (labelId: string) => {
    try {
      await navigator.clipboard.writeText(labelId);
      showToast(`${labelId} 복사됨`);
    } catch {
      showToast(`라벨 ID: ${labelId}`);
    }
  };

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cat of CATEGORIES) counts.set(cat, 0);
    for (const r of reagents) {
      counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
    }
    return counts;
  }, [reagents]);

  const summaryStats = useMemo(() => {
    let expiryAlert = 0;
    let lowStock = 0;
    for (const r of reagents) {
      const exp = getExpiryInfo(r.expiryDate);
      if (exp.status === 'expired' || exp.status === 'expiring') {
        expiryAlert += 1;
      }
      if (r.quantityAmount !== null && r.quantityAmount <= 0) {
        lowStock += 1;
      }
    }
    return {
      total: reagents.length,
      expiryAlert,
      lowStock,
    };
  }, [reagents]);

  const filteredReagents = useMemo(() => {
    const tokens = searchQuery
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = reagents.filter((r) => {
      if (selectedCategory !== 'ALL' && r.category !== selectedCategory) {
        return false;
      }
      if (
        selectedStorage !== 'ALL' &&
        r.storageCondition !== selectedStorage
      ) {
        return false;
      }
      if (quickStatus === 'expiryAlert') {
        const exp = getExpiryInfo(r.expiryDate);
        if (exp.status !== 'expired' && exp.status !== 'expiring') return false;
      } else if (quickStatus === 'lowStock') {
        if (r.quantityAmount === null || r.quantityAmount > 0) return false;
      }

      if (tokens.length > 0) {
        const haystack = [
          r.labelId,
          r.name,
          r.manufacturer,
          r.catalogNumber,
          r.vendor,
          r.category,
          r.form,
          r.concentrationValue,
          r.concentrationUnit,
          r.solvent,
          r.storageCondition,
          r.location,
          r.purchaseDate,
          r.expiryDate,
          r.memo,
          r.updatedByName,
        ]
          .join(' ')
          .toLowerCase();

        for (const token of tokens) {
          if (!haystack.includes(token)) return false;
        }
      }

      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'labelAsc':
          return a.seqNumber - b.seqNumber;
        case 'nameAsc':
          return a.name.localeCompare(b.name, 'ko');
        case 'expiryAsc': {
          const da = a.expiryDate || '9999-12-31';
          const dbVal = b.expiryDate || '9999-12-31';
          return da.localeCompare(dbVal);
        }
        case 'quantityAsc': {
          const qa = a.quantityAmount ?? Number.MAX_SAFE_INTEGER;
          const qb = b.quantityAmount ?? Number.MAX_SAFE_INTEGER;
          return qa - qb;
        }
        case 'newest':
        default:
          return b.seqNumber - a.seqNumber;
      }
    });

    return sorted;
  }, [
    reagents,
    searchQuery,
    selectedCategory,
    selectedStorage,
    quickStatus,
    sortBy,
  ]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'ALL' ||
    selectedStorage !== 'ALL' ||
    quickStatus !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setSelectedStorage('ALL');
    setQuickStatus('all');
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-group">
            <div className="brand-mark">
              <img
                src="./ldm-stock-logo.png"
                alt="LDM LAB 마스코트 로고"
                className="brand-logo-img"
              />
            </div>
            <div>
              <h1 className="brand-title">LDM LAB 시약·스톡 대장</h1>
              <p className="brand-subtitle">
                랩원 공유 시약 및 중요 스톡 인벤토리
              </p>
            </div>
          </div>

          <div className="header-actions">
            <label
              className="actor-pill hide-sm"
              title="수정 시 기록될 이름 (선택)"
            >
              <UserIcon size={13} aria-hidden="true" />
              <input
                id="input-actor-name"
                type="text"
                className="actor-input"
                maxLength={40}
                placeholder="작성자 이름 (선택)"
                value={actorName}
                onChange={(e) => handleActorNameChange(e.target.value)}
              />
            </label>

            <a
              href={LDM_P2P_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary hide-sm"
              title="LDM LAB 구매·주문관리 페이지 열기"
            >
              <ShoppingBag size={14} />
              구매주문관리
              <ExternalLink size={12} />
            </a>

            <button
              type="button"
              id="btn-import-csv"
              className="btn btn-secondary"
              onClick={() => setCsvModalOpen(true)}
            >
              <Upload size={15} />
              엑셀·CSV 업로드
            </button>

            {reagents.length > 0 && (
              <div className="export-menu-wrap" ref={exportMenuRef}>
                <button
                  type="button"
                  id="btn-export-menu"
                  className="btn btn-secondary"
                  aria-expanded={exportMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                >
                  <Download size={15} />
                  백업
                  <ChevronDown size={13} />
                </button>

                {exportMenuOpen && (
                  <div className="export-dropdown" role="menu">
                    <div className="export-dropdown-label">
                      전체 백업 ({reagents.length}건)
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="export-dropdown-item"
                      onClick={() => {
                        exportReagentsToExcel(reagents, '전체');
                        setExportMenuOpen(false);
                        showToast(
                          `전체 ${reagents.length}건을 엑셀(.xlsx)로 백업했습니다.`
                        );
                      }}
                    >
                      <FileSpreadsheet size={15} />
                      <span>
                        <strong>엑셀 백업 (.xlsx)</strong>
                        <small>시약대장 + 백업요약 시트 포함</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="export-dropdown-item"
                      onClick={() => {
                        exportReagentsToCsv(reagents, '전체');
                        setExportMenuOpen(false);
                        showToast(
                          `전체 ${reagents.length}건을 CSV(.csv)로 백업했습니다.`
                        );
                      }}
                    >
                      <Download size={15} />
                      <span>
                        <strong>CSV 백업 (.csv)</strong>
                        <small>한글 호환 UTF-8 CSV 파일</small>
                      </span>
                    </button>

                    {hasActiveFilters && (
                      <>
                        <div className="export-dropdown-divider" />
                        <div className="export-dropdown-label">
                          현재 검색·필터 결과만 ({filteredReagents.length}건)
                        </div>
                        <button
                          type="button"
                          role="menuitem"
                          className="export-dropdown-item"
                          onClick={() => {
                            exportReagentsToExcel(
                              filteredReagents,
                              '필터 결과'
                            );
                            setExportMenuOpen(false);
                            showToast(
                              `필터 결과 ${filteredReagents.length}건을 엑셀(.xlsx)로 내보냈습니다.`
                            );
                          }}
                        >
                          <FileSpreadsheet size={15} />
                          <span>필터 결과 엑셀 (.xlsx)</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="export-dropdown-item"
                          onClick={() => {
                            exportReagentsToCsv(filteredReagents, '필터 결과');
                            setExportMenuOpen(false);
                            showToast(
                              `필터 결과 ${filteredReagents.length}건을 CSV로 내보냈습니다.`
                            );
                          }}
                        >
                          <Download size={15} />
                          <span>필터 결과 CSV (.csv)</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="icon-btn"
              title="목록 새로고침"
              aria-label="목록 새로고침"
              onClick={() => {
                void loadReagents(false);
                showToast('목록을 새로고침했습니다.');
              }}
            >
              <RefreshCw size={15} className={loadingList ? 'spin-icon' : ''} />
            </button>

            <button
              type="button"
              id="btn-open-create"
              className="btn btn-primary"
              onClick={openCreateModal}
            >
              <Plus size={16} />
              시약 등록
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {dataError && (
          <div className="alert-banner" role="alert">
            <span>{dataError}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void loadReagents(false)}
            >
              다시 시도
            </button>
          </div>
        )}

        {/* Summary & Quick Status Filters */}
        <div className="summary-strip">
          <div className="stat-pills" role="group" aria-label="상태 필터">
            <button
              type="button"
              className={`stat-pill ${quickStatus === 'all' ? 'active' : ''}`}
              onClick={() => setQuickStatus('all')}
            >
              <span>전체 항목</span>
              <span className="stat-pill-value">{summaryStats.total}</span>
            </button>
            <button
              type="button"
              className={`stat-pill warn ${quickStatus === 'expiryAlert' ? 'active' : ''}`}
              onClick={() =>
                setQuickStatus(
                  quickStatus === 'expiryAlert' ? 'all' : 'expiryAlert'
                )
              }
            >
              <span>만료·임박 (30일)</span>
              <span className="stat-pill-value">
                {summaryStats.expiryAlert}
              </span>
            </button>
            <button
              type="button"
              className={`stat-pill alert ${quickStatus === 'lowStock' ? 'active' : ''}`}
              onClick={() =>
                setQuickStatus(quickStatus === 'lowStock' ? 'all' : 'lowStock')
              }
            >
              <span>소진 (0)</span>
              <span className="stat-pill-value">{summaryStats.lowStock}</span>
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={resetFilters}
            >
              <X size={14} />
              필터 초기화 ({filteredReagents.length}건 표시)
            </button>
          )}
        </div>

        {/* Search + Category & Storage Controls */}
        <section className="controls-card" aria-label="검색 및 분류 필터">
          <div className="search-row">
            <div className="search-input-wrap">
              <Search size={16} className="search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                id="input-search"
                type="search"
                className="search-input"
                placeholder="시약명, 제조사, Cat.No, ID (LDM-0001), 용매, 실제위치 검색... (단축키 /)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label="검색어 지우기"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <select
              id="select-storage-filter"
              className="filter-select"
              aria-label="보관조건 필터"
              value={selectedStorage}
              onChange={(e) =>
                setSelectedStorage(e.target.value as StorageCondition | 'ALL')
              }
            >
              <option value="ALL">모든 보관조건</option>
              {STORAGE_CONDITIONS.map((cond) => (
                <option key={cond} value={cond}>
                  {cond}
                </option>
              ))}
            </select>

            <select
              id="select-sort"
              className="filter-select"
              aria-label="정렬 기준"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="newest">최신 등록순</option>
              <option value="labelAsc">ID 오름차순</option>
              <option value="nameAsc">시약명 가나다순</option>
              <option value="expiryAsc">유효기간 임박순</option>
              <option value="quantityAsc">남은수량 적은순</option>
            </select>
          </div>

          <div
            className="category-chips"
            role="tablist"
            aria-label="카테고리별 검색"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'ALL'}
              className={`category-chip ${selectedCategory === 'ALL' ? 'active' : ''}`}
              onClick={() => setSelectedCategory('ALL')}
            >
              전체
              <span className="chip-count">{reagents.length}</span>
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                className={`category-chip ${selectedCategory === cat ? 'active' : ''}`}
                onClick={() =>
                  setSelectedCategory(selectedCategory === cat ? 'ALL' : cat)
                }
              >
                {cat}
                <span className="chip-count">
                  {categoryCounts.get(cat) ?? 0}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Desktop Table */}
        <section className="table-card" aria-label="시약 목록 테이블">
          {loadingList ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FlaskConical size={22} />
              </div>
              <h3>목록을 불러오는 중입니다...</h3>
            </div>
          ) : filteredReagents.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FlaskConical size={22} />
              </div>
              <h3>
                {reagents.length === 0
                  ? '아직 등록된 시약이 없습니다'
                  : '검색 조건에 맞는 시약이 없습니다'}
              </h3>
              <p>
                {reagents.length === 0
                  ? '첫 번째 시약이나 스톡을 등록하면 LDM-0001부터 ID가 자동으로 부여됩니다. 구매주문관리(LDM-P2P) 이력에서 바로 불러올 수도 있습니다.'
                  : '검색어나 분류·보관조건 필터를 변경하거나 초기화해 보세요.'}
              </p>
              {reagents.length === 0 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openCreateModal}
                >
                  <Plus size={15} />첫 시약 등록하기
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={resetFilters}
                >
                  필터 초기화
                </button>
              )}
            </div>
          ) : (
            <div className="table-scroll">
              <table className="stock-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>시약명 · 제조사 / Cat.No</th>
                    <th>분류</th>
                    <th>형태</th>
                    <th>보관농도</th>
                    <th>용매·희석용매</th>
                    <th>보관조건</th>
                    <th>실제위치</th>
                    <th>남은수량</th>
                    <th>구매일 / 유효기간</th>
                    <th>관리</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReagents.map((item) => {
                    const exp = getExpiryInfo(item.expiryDate);
                    const isDepleted =
                      item.quantityAmount !== null && item.quantityAmount <= 0;
                    const brandCat = formatBrandCatalog(
                      item.manufacturer,
                      item.catalogNumber
                    );
                    return (
                      <tr
                        key={item.id}
                        className={isDepleted ? 'row-depleted' : ''}
                      >
                        <td>
                          <button
                            type="button"
                            className="id-badge-btn"
                            title="클릭하여 ID 복사"
                            onClick={() => handleCopyId(item.labelId)}
                          >
                            {item.labelId}
                            <Copy size={11} />
                          </button>
                        </td>

                        <td className="reagent-name-cell">
                          <div className="reagent-name-main">{item.name}</div>
                          {brandCat && (
                            <div className="reagent-brand-sub">{brandCat}</div>
                          )}
                          {item.memo && (
                            <div
                              className="reagent-memo-preview"
                              title={item.memo}
                            >
                              {item.memo}
                            </div>
                          )}
                        </td>

                        <td>
                          {item.category ? (
                            <span className="category-tag">
                              {item.category}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="form-text">{item.form || '—'}</td>

                        <td className="mono-num">
                          {formatConcentration(
                            item.concentrationValue,
                            item.concentrationUnit
                          )}
                        </td>

                        <td>{item.solvent || '—'}</td>

                        <td>
                          {item.storageCondition ? (
                            <span
                              className={`temp-badge ${getStorageBadgeClass(item.storageCondition)}`}
                            >
                              {item.storageCondition}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>

                        <td className="location-cell">
                          {item.location || '—'}
                        </td>

                        <td>
                          <div className="qty-control">
                            <button
                              type="button"
                              className="qty-step-btn"
                              aria-label="수량 1 감소"
                              disabled={
                                busyQtyId === item.id ||
                                item.quantityAmount === null ||
                                item.quantityAmount <= 0
                              }
                              onClick={() => handleQuickQty(item, -1)}
                            >
                              <Minus size={12} />
                            </button>
                            <span
                              className={`qty-value ${isDepleted ? 'depleted' : ''}`}
                            >
                              {formatQuantity(
                                item.quantityAmount,
                                item.quantityUnit
                              )}
                            </span>
                            <button
                              type="button"
                              className="qty-step-btn"
                              aria-label="수량 1 증가"
                              disabled={busyQtyId === item.id}
                              onClick={() => handleQuickQty(item, 1)}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        </td>

                        <td>
                          <div className="date-stack">
                            {item.expiryDate && (
                              <span className="date-line">
                                <span className="date-label">유효</span>
                                <span>{item.expiryDate}</span>
                                {(exp.status === 'expired' ||
                                  exp.status === 'expiring') && (
                                  <span className={`expiry-pill ${exp.status}`}>
                                    {exp.badgeText}
                                  </span>
                                )}
                              </span>
                            )}
                            {item.purchaseDate && (
                              <span className="date-line">
                                <span className="date-label">구매</span>
                                <span>{item.purchaseDate}</span>
                              </span>
                            )}
                            {!item.expiryDate && !item.purchaseDate && '—'}
                          </div>
                        </td>

                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              title="라벨 인쇄 / 미리보기"
                              aria-label="라벨 미리보기"
                              onClick={() => setLabelReagent(item)}
                            >
                              <Tag size={15} />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              title="수정 / 삭제"
                              aria-label="수정"
                              onClick={() => openEditModal(item)}
                            >
                              <Pencil size={15} />
                            </button>
                          </div>
                          {item.updatedByName && (
                            <div
                              className="updated-meta"
                              title={`최근 수정: ${item.updatedByName}`}
                            >
                              {item.updatedByName}{' '}
                              {formatShortTimestamp(item.updatedAt)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Mobile Card View */}
        <section className="mobile-list" aria-label="모바일 시약 목록">
          {!loadingList &&
            filteredReagents.map((item) => {
              const exp = getExpiryInfo(item.expiryDate);
              const isDepleted =
                item.quantityAmount !== null && item.quantityAmount <= 0;
              const brandCat = formatBrandCatalog(
                item.manufacturer,
                item.catalogNumber
              );
              return (
                <article key={item.id} className="mobile-card">
                  <div className="mobile-card-top">
                    <div>
                      <button
                        type="button"
                        className="id-badge-btn"
                        onClick={() => handleCopyId(item.labelId)}
                      >
                        {item.labelId}
                        <Copy size={11} />
                      </button>
                      <div
                        className="reagent-name-main"
                        style={{ marginTop: 6, fontSize: 15 }}
                      >
                        {item.name}
                      </div>
                      {brandCat && (
                        <div className="reagent-brand-sub">{brandCat}</div>
                      )}
                    </div>
                    {item.storageCondition && (
                      <span
                        className={`temp-badge ${getStorageBadgeClass(item.storageCondition)}`}
                      >
                        {item.storageCondition}
                      </span>
                    )}
                  </div>

                  <div className="mobile-card-grid">
                    <div>
                      <span className="mobile-field-label">분류 · 형태</span>
                      <span>
                        {[item.category, item.form].filter(Boolean).join(' · ') ||
                          '—'}
                      </span>
                    </div>
                    <div>
                      <span className="mobile-field-label">보관농도</span>
                      <span className="mono-num">
                        {formatConcentration(
                          item.concentrationValue,
                          item.concentrationUnit
                        )}
                      </span>
                    </div>
                    <div>
                      <span className="mobile-field-label">용매·희석용매</span>
                      <span>{item.solvent || '—'}</span>
                    </div>
                    <div>
                      <span className="mobile-field-label">실제위치</span>
                      <span>{item.location || '—'}</span>
                    </div>
                    <div>
                      <span className="mobile-field-label">
                        구매일 / 유효기간
                      </span>
                      <div className="date-stack">
                        {item.expiryDate && (
                          <span className="date-line">
                            유효 {item.expiryDate}
                            {(exp.status === 'expired' ||
                              exp.status === 'expiring') && (
                              <span className={`expiry-pill ${exp.status}`}>
                                {exp.badgeText}
                              </span>
                            )}
                          </span>
                        )}
                        {item.purchaseDate && (
                          <span className="date-line">
                            구매 {item.purchaseDate}
                          </span>
                        )}
                        {!item.expiryDate && !item.purchaseDate && '—'}
                      </div>
                    </div>
                  </div>

                  <div className="mobile-card-footer">
                    <div className="qty-control">
                      <button
                        type="button"
                        className="qty-step-btn"
                        disabled={
                          busyQtyId === item.id ||
                          item.quantityAmount === null ||
                          item.quantityAmount <= 0
                        }
                        onClick={() => handleQuickQty(item, -1)}
                      >
                        <Minus size={12} />
                      </button>
                      <span
                        className={`qty-value ${isDepleted ? 'depleted' : ''}`}
                      >
                        {formatQuantity(item.quantityAmount, item.quantityUnit)}
                      </span>
                      <button
                        type="button"
                        className="qty-step-btn"
                        disabled={busyQtyId === item.id}
                        onClick={() => handleQuickQty(item, 1)}
                      >
                        <Plus size={12} />
                      </button>
                    </div>

                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setLabelReagent(item)}
                      >
                        <Tag size={13} />
                        라벨
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openEditModal(item)}
                      >
                        <Pencil size={13} />
                        수정
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
        </section>
      </main>

      <ReagentModal
        open={modalOpen}
        editingReagent={editingReagent}
        saving={saving}
        p2pCatalog={p2pCatalog}
        p2pLoading={p2pLoading}
        onRefreshP2p={() => void loadP2pCatalog(true)}
        onOpenCsvImport={() => {
          setModalOpen(false);
          setCsvModalOpen(true);
        }}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveReagent}
        onDelete={handleDeleteReagent}
      />

      <LabelModal
        reagent={labelReagent}
        onClose={() => setLabelReagent(null)}
        onCopyId={handleCopyId}
      />

      <CsvImportModal
        open={csvModalOpen}
        importing={importingCsv}
        onClose={() => setCsvModalOpen(false)}
        onImport={handleBulkImport}
      />

      {toastMessage && (
        <div className="toast-container" role="status" aria-live="polite">
          <div className="toast">{toastMessage}</div>
        </div>
      )}
    </div>
  );
}

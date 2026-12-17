import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  Copy,
  Download,
  ExternalLink,
  FlaskConical,
  LogIn,
  LogOut,
  Minus,
  Pencil,
  Plus,
  Search,
  Tag,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  getStandaloneUrl,
  handleFirestoreError,
  isInEmbeddedFrame,
  normalizeLocalhostOrigin,
  OperationType,
  signInWithGooglePopup,
  signOutUser,
} from './firebase';
import {
  adjustReagentQuantity,
  createReagent,
  deleteReagent,
  updateReagent,
} from './reagentService';
import {
  CATEGORIES,
  exportReagentsToCsv,
  formatConcentration,
  formatQuantity,
  formatShortTimestamp,
  getExpiryInfo,
  getStorageBadgeClass,
  STORAGE_CONDITIONS,
  type QuickStatusFilter,
  type Reagent,
  type ReagentCategory,
  type ReagentFormInput,
  type SortKey,
  type StorageCondition,
} from './types';
import { ReagentModal } from './components/ReagentModal';
import { LabelModal } from './components/LabelModal';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showExternalBrowserLink, setShowExternalBrowserLink] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [reagents, setReagents] = useState<Reagent[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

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
  const [saving, setSaving] = useState(false);
  const [busyQtyId, setBusyQtyId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 2600);
  };

  useEffect(() => {
    normalizeLocalhostOrigin();
    if (isInEmbeddedFrame()) {
      setShowExternalBrowserLink(true);
    }
  }, []);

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
    let unsubReagents: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      setAuthError(null);

      unsubReagents?.();
      unsubReagents = null;

      if (!currentUser) {
        setReagents([]);
        setLoadingList(false);
        return;
      }

      setLoadingList(true);
      setDataError(null);

      const q = query(
        collection(db, 'reagents'),
        orderBy('seqNumber', 'desc')
      );

      unsubReagents = onSnapshot(
        q,
        (snap) => {
          const items: Reagent[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            const toIso = (val: unknown): string => {
              if (!val) return '';
              if (
                typeof val === 'object' &&
                val !== null &&
                'toDate' in val &&
                typeof (val as { toDate?: unknown }).toDate === 'function'
              ) {
                return (val as { toDate: () => Date }).toDate().toISOString();
              }
              return String(val);
            };
            return {
              id: docSnap.id,
              labelId: String(d.labelId ?? ''),
              seqNumber: Number(d.seqNumber ?? 0),
              name: String(d.name ?? ''),
              category: (d.category as ReagentCategory) || '기타',
              form: (d.form as Reagent['form']) || '기타',
              concentrationValue: String(d.concentrationValue ?? ''),
              concentrationUnit: String(d.concentrationUnit ?? ''),
              solvent: String(d.solvent ?? ''),
              storageCondition: (d.storageCondition as StorageCondition) || '기타',
              location: String(d.location ?? ''),
              quantityAmount: Number(d.quantityAmount ?? 0),
              quantityUnit: String(d.quantityUnit ?? ''),
              purchaseDate: String(d.purchaseDate ?? ''),
              expiryDate: String(d.expiryDate ?? ''),
              memo: String(d.memo ?? ''),
              createdBy: String(d.createdBy ?? ''),
              createdByName: String(d.createdByName ?? ''),
              createdAt: toIso(d.createdAt),
              updatedBy: String(d.updatedBy ?? ''),
              updatedByName: String(d.updatedByName ?? ''),
              updatedAt: toIso(d.updatedAt),
            };
          });
          setReagents(items);
          setLoadingList(false);
        },
        (err) => {
          setLoadingList(false);
          setDataError('시약 목록을 불러오는 중 권한 또는 연결 오류가 발생했습니다.');
          try {
            handleFirestoreError(err, OperationType.LIST, 'reagents');
          } catch {
            // Logged via handleFirestoreError
          }
        }
      );
    });

    return () => {
      unsubReagents?.();
      unsubAuth();
    };
  }, []);

  const handleSignIn = async (): Promise<User | null> => {
    setSigningIn(true);
    setAuthError(null);
    const result = await signInWithGooglePopup();
    setSigningIn(false);

    if (result.needsExternalBrowser) {
      setShowExternalBrowserLink(true);
    }
    if (result.errorMessage) {
      setAuthError(result.errorMessage);
    }
    return result.user;
  };

  const handleSignOut = async () => {
    await signOutUser();
    showToast('로그아웃되었습니다.');
  };

  const openCreateModal = () => {
    setEditingReagent(null);
    setModalOpen(true);
  };

  const openEditModal = (reagent: Reagent) => {
    setEditingReagent(reagent);
    setModalOpen(true);
  };

  const handleSaveReagent = async (input: ReagentFormInput) => {
    setSaving(true);
    setDataError(null);
    try {
      let activeUser = auth.currentUser;
      if (!activeUser) {
        activeUser = await handleSignIn();
        if (!activeUser) {
          setSaving(false);
          return;
        }
      }

      if (editingReagent) {
        await updateReagent(editingReagent.id, input, activeUser);
        setModalOpen(false);
        showToast(`${editingReagent.labelId} 정보가 수정되었습니다.`);
      } else {
        const created = await createReagent(input, activeUser);
        setModalOpen(false);
        showToast(`새 시약이 ${created.labelId} 라벨로 등록되었습니다.`);
      }
    } catch {
      setDataError('저장 중 오류가 발생했습니다. 로그인 상태와 입력값을 확인해 주세요.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReagent = async (reagent: Reagent) => {
    setSaving(true);
    setDataError(null);
    try {
      await deleteReagent(reagent.id);
      setModalOpen(false);
      showToast(`${reagent.labelId} (${reagent.name}) 항목이 삭제되었습니다.`);
    } catch {
      setDataError('삭제 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickQty = async (reagent: Reagent, delta: number) => {
    if (!auth.currentUser) {
      await handleSignIn();
      return;
    }
    setBusyQtyId(reagent.id);
    try {
      await adjustReagentQuantity(reagent, delta, auth.currentUser);
    } catch {
      setDataError('수량 변경 중 오류가 발생했습니다.');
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
      if (r.quantityAmount <= 0) {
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
        if (r.quantityAmount > 0) return false;
      }

      if (tokens.length > 0) {
        const haystack = [
          r.labelId,
          r.name,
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
        case 'quantityAsc':
          return a.quantityAmount - b.quantityAmount;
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
            <div className="brand-mark" aria-hidden="true">
              <FlaskConical size={20} />
            </div>
            <div>
              <h1 className="brand-title">LDM LAB 시약·스톡 대장</h1>
              <p className="brand-subtitle">
                랩원 공유 시약 및 중요 스톡 인벤토리
              </p>
            </div>
          </div>

          <div className="header-actions">
            {user && reagents.length > 0 && (
              <button
                type="button"
                id="btn-export-csv"
                className="btn btn-secondary hide-sm"
                onClick={() => {
                  exportReagentsToCsv(filteredReagents);
                  showToast(
                    `${filteredReagents.length}건의 목록을 CSV로 내보냈습니다.`
                  );
                }}
              >
                <Download size={15} />
                CSV 내보내기
              </button>
            )}

            <button
              type="button"
              id="btn-open-create"
              className="btn btn-primary"
              onClick={openCreateModal}
            >
              <Plus size={16} />
              시약 등록
            </button>

            {authReady &&
              (user ? (
                <div className="user-pill">
                  {user.photoURL ? (
                    <img
                      className="user-avatar"
                      src={user.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="user-avatar">
                      {(user.displayName || user.email || 'L')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="user-name hide-sm">
                    {user.displayName || user.email?.split('@')[0]}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    title="로그아웃"
                    aria-label="로그아웃"
                    onClick={handleSignOut}
                  >
                    <LogOut size={14} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  id="btn-header-signin"
                  className="btn btn-secondary"
                  disabled={signingIn}
                  onClick={handleSignIn}
                >
                  <LogIn size={15} />
                  {signingIn ? '로그인 중...' : 'Google 로그인'}
                </button>
              ))}
          </div>
        </div>
      </header>

      <main className="main-container">
        {authReady && !user && (
          <section className="signin-banner" aria-label="로그인 안내">
            <div className="signin-banner-text">
              <h2>랩원 Google 계정으로 로그인해 실시간 대장을 열어보세요</h2>
              <p>
                로그인하면 등록된 모든 시약·스톡을 검색하고, 신규 등록(ID 자동
                라벨링) 및 수량·위치 수정을 바로 함께 진행할 수 있습니다.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                id="btn-banner-signin"
                className="btn btn-primary"
                disabled={signingIn}
                onClick={handleSignIn}
              >
                <LogIn size={15} />
                {signingIn ? '로그인 중...' : 'Google로 로그인'}
              </button>
              {showExternalBrowserLink && (
                <a
                  href={getStandaloneUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                >
                  <ExternalLink size={14} />
                  새 브라우저에서 로그인
                </a>
              )}
            </div>
          </section>
        )}

        {(authError || dataError) && (
          <div className="alert-banner" role="alert">
            <span>{authError || dataError}</span>
            {showExternalBrowserLink && (
              <a
                href={getStandaloneUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary btn-sm"
              >
                <ExternalLink size={13} />
                Open in Browser to Sign In
              </a>
            )}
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
                placeholder="시약명, 라벨 ID (LDM-0001), 용매, 실제위치, 메모 검색... (단축키 /)"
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
          {!authReady || loadingList ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FlaskConical size={22} />
              </div>
              <h3>목록을 불러오는 중입니다...</h3>
            </div>
          ) : !user ? (
            <div className="empty-state">
              <div className="empty-icon">
                <FlaskConical size={22} />
              </div>
              <h3>LDM LAB 공용 시약·스톡 대장</h3>
              <p>
                상단의 <strong>Google로 로그인</strong> 버튼을 눌러 랩
                인벤토리를 확인하거나, <strong>시약 등록</strong> 버튼으로 바로
                새 시약을 등록할 수 있습니다.
              </p>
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
                  ? '첫 번째 시약이나 스톡을 등록하면 LDM-0001부터 ID가 자동으로 부여됩니다.'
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
                    <th>시약명</th>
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
                    const isDepleted = item.quantityAmount <= 0;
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
                          <span className="category-tag">{item.category}</span>
                        </td>

                        <td className="form-text">{item.form}</td>

                        <td className="mono-num">
                          {formatConcentration(
                            item.concentrationValue,
                            item.concentrationUnit
                          )}
                        </td>

                        <td>{item.solvent || '—'}</td>

                        <td>
                          <span
                            className={`temp-badge ${getStorageBadgeClass(item.storageCondition)}`}
                          >
                            {item.storageCondition}
                          </span>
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
          {user &&
            !loadingList &&
            filteredReagents.map((item) => {
              const exp = getExpiryInfo(item.expiryDate);
              const isDepleted = item.quantityAmount <= 0;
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
                    </div>
                    <span
                      className={`temp-badge ${getStorageBadgeClass(item.storageCondition)}`}
                    >
                      {item.storageCondition}
                    </span>
                  </div>

                  <div className="mobile-card-grid">
                    <div>
                      <span className="mobile-field-label">분류 · 형태</span>
                      <span>
                        {item.category} · {item.form}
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
                          busyQtyId === item.id || item.quantityAmount <= 0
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
        canDelete={Boolean(
          editingReagent &&
            user &&
            (editingReagent.createdBy === user.uid ||
              (user.email === 'ivyheart2@gmail.com' && user.emailVerified))
        )}
        saving={saving}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveReagent}
        onDelete={handleDeleteReagent}
      />

      <LabelModal
        reagent={labelReagent}
        onClose={() => setLabelReagent(null)}
        onCopyId={handleCopyId}
      />

      {toastMessage && (
        <div className="toast-container" role="status" aria-live="polite">
          <div className="toast">{toastMessage}</div>
        </div>
      )}
    </div>
  );
}

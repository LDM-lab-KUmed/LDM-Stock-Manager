import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  CONCENTRATION_UNIT_SUGGESTIONS,
  FORMS,
  QUANTITY_UNIT_SUGGESTIONS,
  SOLVENT_SUGGESTIONS,
  STORAGE_CONDITIONS,
  type P2pCatalogItem,
  type Reagent,
  type ReagentCategory,
  type ReagentForm,
  type ReagentFormInput,
  type StorageCondition,
} from '../types';

interface ReagentModalProps {
  open: boolean;
  editingReagent: Reagent | null;
  saving: boolean;
  p2pCatalog: P2pCatalogItem[];
  p2pLoading: boolean;
  onRefreshP2p: () => void;
  onOpenCsvImport?: () => void;
  onClose: () => void;
  onSave: (input: ReagentFormInput) => Promise<void>;
  onDelete?: (reagent: Reagent) => Promise<void>;
}

const DEFAULT_FORM: ReagentFormInput = {
  name: '',
  manufacturer: '',
  catalogNumber: '',
  vendor: '',
  category: CATEGORIES[0],
  form: FORMS[1],
  concentrationValue: '',
  concentrationUnit: '',
  solvent: '',
  storageCondition: '4°C',
  location: '',
  quantityAmount: 1,
  quantityUnit: '개',
  purchaseDate: '',
  expiryDate: '',
  memo: '',
};

export const ReagentModal: React.FC<ReagentModalProps> = ({
  open,
  editingReagent,
  saving,
  p2pCatalog,
  p2pLoading,
  onRefreshP2p,
  onOpenCsvImport,
  onClose,
  onSave,
  onDelete,
}) => {
  const [form, setForm] = useState<ReagentFormInput>(DEFAULT_FORM);
  const [quantityText, setQuantityText] = useState<string>('1');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [p2pQuery, setP2pQuery] = useState('');
  const [showP2pResults, setShowP2pResults] = useState(false);

  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    setConfirmDelete(false);
    setP2pQuery('');
    setShowP2pResults(false);
    if (editingReagent) {
      setForm({
        name: editingReagent.name,
        manufacturer: editingReagent.manufacturer,
        catalogNumber: editingReagent.catalogNumber,
        vendor: editingReagent.vendor,
        category: editingReagent.category,
        form: editingReagent.form,
        concentrationValue: editingReagent.concentrationValue,
        concentrationUnit: editingReagent.concentrationUnit,
        solvent: editingReagent.solvent,
        storageCondition: editingReagent.storageCondition,
        location: editingReagent.location,
        quantityAmount: editingReagent.quantityAmount,
        quantityUnit: editingReagent.quantityUnit,
        purchaseDate: editingReagent.purchaseDate,
        expiryDate: editingReagent.expiryDate,
        memo: editingReagent.memo,
      });
      setQuantityText(
        editingReagent.quantityAmount === null ||
          editingReagent.quantityAmount === undefined
          ? ''
          : String(editingReagent.quantityAmount)
      );
    } else {
      setForm(DEFAULT_FORM);
      setQuantityText('1');
    }
  }, [open, editingReagent]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  const p2pMatches = useMemo(() => {
    const q = p2pQuery.trim().toLowerCase();
    if (!q) return p2pCatalog.slice(0, 8);
    const tokens = q.split(/\s+/).filter(Boolean);
    const matched: P2pCatalogItem[] = [];
    for (const item of p2pCatalog) {
      const hay = [
        item.name,
        item.manufacturer,
        item.catalogNumber,
        item.vendor,
        item.sizeUnit,
      ]
        .join(' ')
        .toLowerCase();
      if (tokens.every((t) => hay.includes(t))) {
        matched.push(item);
        if (matched.length >= 12) break;
      }
    }
    return matched;
  }, [p2pCatalog, p2pQuery]);

  if (!open) return null;

  const applyP2pItem = (item: P2pCatalogItem) => {
    setForm((prev) => ({
      ...prev,
      name: item.name || prev.name,
      manufacturer: item.manufacturer || prev.manufacturer,
      catalogNumber: item.catalogNumber || prev.catalogNumber,
      vendor: item.vendor || prev.vendor,
      purchaseDate: item.orderDate || prev.purchaseDate,
      memo:
        !prev.memo && item.sizeUnit
          ? `주문 규격: ${item.sizeUnit}`
          : prev.memo,
    }));
    setShowP2pResults(false);
    setP2pQuery('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setValidationError('시약명을 입력해 주세요.');
      return;
    }

    let parsedQty: number | null = null;
    if (quantityText.trim() !== '') {
      const n = Number(quantityText);
      if (Number.isNaN(n) || n < 0) {
        setValidationError('남은 수량은 0 이상의 숫자로 입력해 주세요.');
        return;
      }
      parsedQty = n;
    }

    setValidationError(null);
    await onSave({
      ...form,
      name: trimmedName,
      quantityAmount: parsedQty,
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reagent-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="reagent-modal-title" className="modal-title">
              {editingReagent
                ? `시약 정보 수정 · ${editingReagent.labelId}`
                : '새 시약·스톡 등록'}
            </h2>
            <p className="modal-subtitle">
              {editingReagent
                ? '수정한 내용은 모든 랩원 화면에 실시간으로 반영됩니다.'
                : '저장 시 고유 라벨 ID가 자동으로 발급됩니다.'}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="닫기"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {!editingReagent && (
              <div className="auto-id-notice">
                <span>
                  자동 ID 라벨링{' '}
                  <strong className="auto-id-code">LDM-XXXX 자동 발급</strong>
                </span>
                {onOpenCsvImport && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={onOpenCsvImport}
                  >
                    엑셀·CSV로 여러 개 한 번에 등록
                  </button>
                )}
              </div>
            )}

            {/* LDM-P2P 구매주문관리 연동 검색 */}
            <div className="p2p-picker-box">
              <div className="p2p-picker-header">
                <span className="p2p-picker-title">
                  <ShoppingBag size={14} />
                  구매주문관리(LDM-P2P)에서 시약명·제조사·Cat.No 불러오기
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={p2pLoading}
                  onClick={onRefreshP2p}
                  title="구매주문 시트 최신화"
                >
                  <RefreshCw
                    size={12}
                    className={p2pLoading ? 'spin-icon' : ''}
                  />
                  {p2pLoading
                    ? '불러오는 중...'
                    : `${p2pCatalog.length.toLocaleString()}품목`}
                </button>
              </div>
              <div className="p2p-search-wrap">
                <Search size={14} className="search-icon" aria-hidden="true" />
                <input
                  id="input-p2p-lookup"
                  type="text"
                  className="form-input p2p-search-input"
                  placeholder="구매 이력 검색 (시약명, 제조사, Cat.No, 업체명) → 클릭 시 자동 입력"
                  value={p2pQuery}
                  onFocus={() => setShowP2pResults(true)}
                  onChange={(e) => {
                    setP2pQuery(e.target.value);
                    setShowP2pResults(true);
                  }}
                />
                {p2pQuery && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    aria-label="검색 지우기"
                    onClick={() => setP2pQuery('')}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {showP2pResults && (
                <div className="p2p-results-list" role="listbox">
                  {p2pLoading && p2pCatalog.length === 0 ? (
                    <div className="p2p-empty-row">
                      구매주문 시트를 불러오는 중입니다...
                    </div>
                  ) : p2pMatches.length === 0 ? (
                    <div className="p2p-empty-row">
                      일치하는 구매 이력이 없습니다. 아래에 직접 입력해 주세요.
                    </div>
                  ) : (
                    p2pMatches.map((item, idx) => (
                      <button
                        key={`${item.name}-${item.catalogNumber}-${idx}`}
                        type="button"
                        className="p2p-result-item"
                        onClick={() => applyP2pItem(item)}
                      >
                        <div className="p2p-result-top">
                          <span className="p2p-result-name">{item.name}</span>
                          {item.orderDate && (
                            <span className="p2p-result-date">
                              최근 주문 {item.orderDate}
                            </span>
                          )}
                        </div>
                        <div className="p2p-result-meta">
                          {item.manufacturer && (
                            <span>제조사: {item.manufacturer}</span>
                          )}
                          {item.catalogNumber && (
                            <span className="mono-num">
                              Cat. {item.catalogNumber}
                            </span>
                          )}
                          {item.sizeUnit && <span>규격: {item.sizeUnit}</span>}
                          {item.vendor && <span>{item.vendor}</span>}
                        </div>
                      </button>
                    ))
                  )}
                  <button
                    type="button"
                    className="p2p-close-bar"
                    onClick={() => setShowP2pResults(false)}
                  >
                    목록 닫기
                  </button>
                </div>
              )}
            </div>

            {validationError && (
              <div className="alert-banner" role="alert">
                <span>{validationError}</span>
              </div>
            )}

            <div className="form-grid">
              <div className="form-field full">
                <label className="form-label" htmlFor="field-name">
                  시약명 <span className="required-dot">*</span>
                </label>
                <input
                  id="field-name"
                  className="form-input"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="예: Trypsin-EDTA (0.25%), Poly-D-Lysine, Anti-GAPDH"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  autoFocus
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-manufacturer">
                  제조사 (Brand)
                </label>
                <input
                  id="field-manufacturer"
                  className="form-input"
                  type="text"
                  maxLength={80}
                  placeholder="예: Thermo, Sigma, Gibco, Clontech"
                  value={form.manufacturer}
                  onChange={(e) =>
                    setForm({ ...form, manufacturer: e.target.value })
                  }
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-catno">
                  Cat. No.
                </label>
                <input
                  id="field-catno"
                  className="form-input"
                  type="text"
                  maxLength={60}
                  placeholder="예: A3890401, 15140-122"
                  value={form.catalogNumber}
                  onChange={(e) =>
                    setForm({ ...form, catalogNumber: e.target.value })
                  }
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-category">
                  분류
                </label>
                <select
                  id="field-category"
                  className="form-select"
                  value={form.category}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      category: e.target.value as ReagentCategory | '',
                    })
                  }
                >
                  <option value="">— (미선택)</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-form">
                  형태
                </label>
                <select
                  id="field-form"
                  className="form-select"
                  value={form.form}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      form: e.target.value as ReagentForm | '',
                    })
                  }
                >
                  <option value="">— (미선택)</option>
                  {FORMS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-conc-val">
                  보관농도 (단위 직접 입력)
                </label>
                <div className="inline-pair">
                  <input
                    id="field-conc-val"
                    className="form-input"
                    type="text"
                    maxLength={40}
                    placeholder="예: 10, 100, 1X"
                    value={form.concentrationValue}
                    onChange={(e) =>
                      setForm({ ...form, concentrationValue: e.target.value })
                    }
                  />
                  <input
                    id="field-conc-unit"
                    className="form-input"
                    type="text"
                    maxLength={30}
                    list="concentration-unit-options"
                    placeholder="단위 (mM, mg/mL)"
                    value={form.concentrationUnit}
                    onChange={(e) =>
                      setForm({ ...form, concentrationUnit: e.target.value })
                    }
                  />
                </div>
                <datalist id="concentration-unit-options">
                  {CONCENTRATION_UNIT_SUGGESTIONS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-solvent">
                  용매·희석용매
                </label>
                <input
                  id="field-solvent"
                  className="form-input"
                  type="text"
                  maxLength={80}
                  list="solvent-options"
                  placeholder="예: DMSO, DW, 1X PBS, Ethanol"
                  value={form.solvent}
                  onChange={(e) =>
                    setForm({ ...form, solvent: e.target.value })
                  }
                />
                <datalist id="solvent-options">
                  {SOLVENT_SUGGESTIONS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-storage">
                  보관조건
                </label>
                <select
                  id="field-storage"
                  className="form-select"
                  value={form.storageCondition}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      storageCondition: e.target.value as StorageCondition | '',
                    })
                  }
                >
                  <option value="">— (미선택)</option>
                  {STORAGE_CONDITIONS.map((cond) => (
                    <option key={cond} value={cond}>
                      {cond}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-location">
                  실제위치
                </label>
                <input
                  id="field-location"
                  className="form-input"
                  type="text"
                  maxLength={120}
                  placeholder="예: 4°C 냉장고 2단 Box A, -80°C Rack 3"
                  value={form.location}
                  onChange={(e) =>
                    setForm({ ...form, location: e.target.value })
                  }
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-qty-amount">
                  남은수량
                </label>
                <div className="inline-pair">
                  <input
                    id="field-qty-amount"
                    className="form-input"
                    type="number"
                    min="0"
                    step="any"
                    placeholder="수량 (선택)"
                    value={quantityText}
                    onChange={(e) => setQuantityText(e.target.value)}
                  />
                  <input
                    id="field-qty-unit"
                    className="form-input"
                    type="text"
                    maxLength={30}
                    list="quantity-unit-options"
                    placeholder="단위 (mL, vial, 개)"
                    value={form.quantityUnit}
                    onChange={(e) =>
                      setForm({ ...form, quantityUnit: e.target.value })
                    }
                  />
                </div>
                <datalist id="quantity-unit-options">
                  {QUANTITY_UNIT_SUGGESTIONS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-purchase-date">
                  구매일 / 유효기간
                </label>
                <div className="inline-pair">
                  <div>
                    <input
                      id="field-purchase-date"
                      className="form-input"
                      type="date"
                      aria-label="구매일"
                      value={form.purchaseDate}
                      onChange={(e) =>
                        setForm({ ...form, purchaseDate: e.target.value })
                      }
                    />
                    <span className="field-hint">구매일 (선택)</span>
                  </div>
                  <div>
                    <input
                      id="field-expiry-date"
                      className="form-input"
                      type="date"
                      aria-label="유효기간"
                      value={form.expiryDate}
                      onChange={(e) =>
                        setForm({ ...form, expiryDate: e.target.value })
                      }
                    />
                    <span className="field-hint">유효기간 (선택)</span>
                  </div>
                </div>
              </div>

              <div className="form-field full">
                <label className="form-label" htmlFor="field-memo">
                  메모 (선택)
                </label>
                <textarea
                  id="field-memo"
                  className="form-textarea"
                  maxLength={300}
                  placeholder="aliquoting 정보, 공급업체, 주의사항 등 필요한 메모를 남겨주세요."
                  value={form.memo}
                  onChange={(e) => setForm({ ...form, memo: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            {editingReagent && onDelete && (
              <div>
                {confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={saving}
                    onClick={() => onDelete(editingReagent)}
                  >
                    정말 삭제하기
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    disabled={saving}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} />
                    삭제
                  </button>
                )}
              </div>
            )}

            <div className="modal-footer-right">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={onClose}
              >
                취소
              </button>
              <button
                type="submit"
                id="btn-save-reagent"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving
                  ? '저장 중...'
                  : editingReagent
                    ? '변경사항 저장'
                    : '등록 및 ID 발급'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

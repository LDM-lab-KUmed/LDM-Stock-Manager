import React, { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  CATEGORIES,
  CONCENTRATION_UNIT_SUGGESTIONS,
  FORMS,
  QUANTITY_UNIT_SUGGESTIONS,
  SOLVENT_SUGGESTIONS,
  STORAGE_CONDITIONS,
  type Reagent,
  type ReagentCategory,
  type ReagentForm,
  type ReagentFormInput,
  type StorageCondition,
} from '../types';

interface ReagentModalProps {
  open: boolean;
  editingReagent: Reagent | null;
  canDelete?: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (input: ReagentFormInput) => Promise<void>;
  onDelete?: (reagent: Reagent) => Promise<void>;
}

const DEFAULT_FORM: ReagentFormInput = {
  name: '',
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
  canDelete = false,
  saving,
  onClose,
  onSave,
  onDelete,
}) => {
  const [form, setForm] = useState<ReagentFormInput>(DEFAULT_FORM);
  const [quantityText, setQuantityText] = useState<string>('1');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setValidationError(null);
    setConfirmDelete(false);
    if (editingReagent) {
      setForm({
        name: editingReagent.name,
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
      setQuantityText(String(editingReagent.quantityAmount));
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

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setValidationError('시약명을 입력해 주세요.');
      return;
    }

    const parsedQty = Number(quantityText);
    if (quantityText.trim() === '' || Number.isNaN(parsedQty) || parsedQty < 0) {
      setValidationError('남은 수량은 0 이상의 숫자로 입력해 주세요.');
      return;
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
                <span>1. 자동 ID 라벨링</span>
                <span className="auto-id-code">등록 시 LDM-XXXX 자동 발급</span>
              </div>
            )}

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
                  placeholder="예: Trypsin-EDTA (0.25%), Lipofectamine 3000, Anti-GAPDH"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  autoFocus
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-category">
                  분류 <span className="required-dot">*</span>
                </label>
                <select
                  id="field-category"
                  className="form-select"
                  value={form.category}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      category: e.target.value as ReagentCategory,
                    })
                  }
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="field-form">
                  형태 <span className="required-dot">*</span>
                </label>
                <select
                  id="field-form"
                  className="form-select"
                  value={form.form}
                  onChange={(e) =>
                    setForm({ ...form, form: e.target.value as ReagentForm })
                  }
                >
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
                  보관조건 <span className="required-dot">*</span>
                </label>
                <select
                  id="field-storage"
                  className="form-select"
                  value={form.storageCondition}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      storageCondition: e.target.value as StorageCondition,
                    })
                  }
                >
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
                  남은수량 <span className="required-dot">*</span>
                </label>
                <div className="inline-pair">
                  <input
                    id="field-qty-amount"
                    className="form-input"
                    type="number"
                    min="0"
                    step="any"
                    required
                    placeholder="수량"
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
                  placeholder="카탈로그 번호, 제조사, aliquoting 정보 등 필요한 메모를 남겨주세요."
                  value={form.memo}
                  onChange={(e) => setForm({ ...form, memo: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            {editingReagent && onDelete && canDelete && (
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
            {editingReagent && !canDelete && (
              <span className="field-hint">
                삭제는 등록자 또는 관리자만 가능합니다
              </span>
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

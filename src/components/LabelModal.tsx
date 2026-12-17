import React, { useEffect } from 'react';
import { Copy, Printer, X } from 'lucide-react';
import {
  formatBrandCatalog,
  formatConcentration,
  type Reagent,
} from '../types';

interface LabelModalProps {
  reagent: Reagent | null;
  onClose: () => void;
  onCopyId: (labelId: string) => void;
}

export const LabelModal: React.FC<LabelModalProps> = ({
  reagent,
  onClose,
  onCopyId,
}) => {
  useEffect(() => {
    if (!reagent) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reagent, onClose]);

  if (!reagent) return null;

  const conc = formatConcentration(
    reagent.concentrationValue,
    reagent.concentrationUnit
  );
  const brandCat = formatBrandCatalog(
    reagent.manufacturer,
    reagent.catalogNumber
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="label-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel narrow">
        <div className="modal-header">
          <div>
            <h2 id="label-modal-title" className="modal-title">
              라벨 미리보기 · {reagent.labelId}
            </h2>
            <p className="modal-subtitle">
              튜브나 시약병에 부착할 라벨을 인쇄하거나 ID를 복사하세요.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="닫기"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="label-preview-box printable-label-area">
            <div className="label-preview-top">
              <span className="label-preview-id">{reagent.labelId}</span>
              {reagent.storageCondition && (
                <span className="label-preview-temp">
                  {reagent.storageCondition}
                </span>
              )}
            </div>
            <div className="label-preview-name">{reagent.name}</div>
            {brandCat && <div className="label-preview-brand">{brandCat}</div>}
            <div className="label-preview-meta">
              {reagent.category && <span>분류: {reagent.category}</span>}
              {conc !== '—' && <span>농도: {conc}</span>}
              {reagent.solvent && <span>용매: {reagent.solvent}</span>}
              {reagent.location && <span>위치: {reagent.location}</span>}
              {reagent.expiryDate && <span>유효: {reagent.expiryDate}</span>}
              {!reagent.expiryDate && reagent.purchaseDate && (
                <span>구매: {reagent.purchaseDate}</span>
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onCopyId(reagent.labelId)}
          >
            <Copy size={14} />
            ID 복사
          </button>
          <div className="modal-footer-right">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
            >
              닫기
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              라벨 인쇄
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

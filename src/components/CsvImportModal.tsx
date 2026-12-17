import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  downloadCsvTemplate,
  downloadExcelTemplate,
  parseSpreadsheetFile,
  type ParsedCsvRow,
} from '../csvImport';
import {
  formatBrandCatalog,
  formatConcentration,
  formatQuantity,
  type ReagentFormInput,
} from '../types';

interface CsvImportModalProps {
  open: boolean;
  importing: boolean;
  onClose: () => void;
  onImport: (inputs: ReagentFormInput[]) => Promise<void>;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  open,
  importing,
  onClose,
  onImport,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [sourceLabel, setSourceLabel] = useState<string>('');
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);
  const [skippedCount, setSkippedCount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedFile(null);
    setFileName('');
    setSourceLabel('');
    setSheetNames([]);
    setSelectedSheet(null);
    setRows([]);
    setSkippedCount(0);
    setErrorMsg(null);
    setDragOver(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, importing, onClose]);

  if (!open) return null;

  const parseFile = async (file: File, preferredSheet?: string) => {
    setErrorMsg(null);
    if (!/\.(xlsx|xls|xlsm|ods|csv)$/i.test(file.name)) {
      setErrorMsg(
        '엑셀(.xlsx, .xls) 또는 CSV(.csv) 파일만 업로드할 수 있습니다.'
      );
      return;
    }

    try {
      const parsed = await parseSpreadsheetFile(file, preferredSheet);
      setSelectedFile(file);
      setFileName(file.name);
      setSourceLabel(parsed.sourceLabel);
      setSheetNames(parsed.sheetNames);
      setSelectedSheet(parsed.selectedSheet);
      setRows(parsed.rows);
      setSkippedCount(parsed.skipped.length);

      if (parsed.rows.length === 0) {
        setErrorMsg(
          parsed.sheetNames.length > 1
            ? '선택된 시트에서 시약 데이터를 찾지 못했습니다. 위에서 다른 시트 탭을 선택해 보세요.'
            : '등록할 수 있는 시약 행을 찾지 못했습니다. "시약명" 열이 포함되어 있는지 확인해 주세요.'
        );
      }
    } catch {
      setErrorMsg(
        '파일을 읽는 중 오류가 발생했습니다. 암호가 걸려 있거나 손상된 엑셀 파일이 아닌지 확인해 주세요.'
      );
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void parseFile(file);
    }
    e.target.value = '';
  };

  const handleSheetChange = (nextSheet: string) => {
    if (!selectedFile) return;
    void parseFile(selectedFile, nextSheet);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void parseFile(file);
    }
  };

  const removeRow = (idxToRemove: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== idxToRemove));
  };

  const handleConfirmImport = async () => {
    if (rows.length === 0) return;
    await onImport(rows.map((r) => r.input));
  };

  const totalWarnings = rows.reduce((sum, r) => sum + r.warnings.length, 0);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !importing) onClose();
      }}
    >
      <div className="modal-panel wide">
        <div className="modal-header">
          <div>
            <h2 id="csv-modal-title" className="modal-title">
              엑셀 · CSV 파일로 시약 일괄 등록
            </h2>
            <p className="modal-subtitle">
              엑셀(.xlsx, .xls) 또는 CSV 파일을 올리면 ID(LDM-XXXX)가 순서대로 자동 발급됩니다.
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="닫기"
            disabled={importing}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="csv-toolbar">
            <span className="csv-hint-text">
              .xlsx / .xls / .csv 모두 지원 · 한글 인코딩 및 엑셀 날짜 자동 인식
            </span>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={downloadExcelTemplate}
              >
                <Download size={13} />
                엑셀 양식 (.xlsx)
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={downloadCsvTemplate}
              >
                <Download size={13} />
                CSV 양식
              </button>
            </div>
          </div>

          <div
            className={`csv-dropzone ${dragOver ? 'drag-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
          >
            <input
              ref={fileInputRef}
              id="input-csv-file"
              type="file"
              accept=".xlsx,.xls,.xlsm,.ods,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <div className="csv-drop-icon">
              {fileName ? <FileSpreadsheet size={24} /> : <Upload size={24} />}
            </div>
            <div className="csv-drop-title">
              {fileName
                ? `${fileName} (${sourceLabel})`
                : '엑셀(.xlsx, .xls) 또는 CSV 파일을 여기로 끌어다 놓거나 클릭하세요'}
            </div>
            <div className="csv-drop-sub">
              지원 헤더: 시약명, 제조사, Cat. No., 분류, 형태, 보관농도, 농도단위, 용매, 보관조건, 실제위치, 남은수량, 수량단위, 구매일, 유효기간, 메모
            </div>
          </div>

          {sheetNames.length > 1 && (
            <div className="csv-toolbar">
              <label
                htmlFor="select-excel-sheet"
                className="form-label"
                style={{ margin: 0 }}
              >
                불러올 엑셀 시트 탭 선택:
              </label>
              <select
                id="select-excel-sheet"
                className="filter-select"
                style={{ height: 32 }}
                value={selectedSheet || sheetNames[0]}
                onChange={(e) => handleSheetChange(e.target.value)}
              >
                {sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {errorMsg && (
            <div className="alert-banner" role="alert">
              <span>{errorMsg}</span>
            </div>
          )}

          {rows.length > 0 && (
            <div className="csv-preview-section">
              <div className="csv-preview-summary">
                <span>
                  등록 예정 <strong>{rows.length}건</strong>
                  {selectedSheet && ` (${selectedSheet} 시트)`}
                  {skippedCount > 0 && ` · 빈 행 ${skippedCount}건 제외`}
                </span>
                {totalWarnings > 0 && (
                  <span className="csv-warn-pill">
                    <AlertTriangle size={12} />
                    자동 보정 {totalWarnings}건 (확인 가능)
                  </span>
                )}
              </div>

              <div className="csv-preview-scroll">
                <table className="csv-preview-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>시약명 · 제조사 / Cat.No</th>
                      <th>분류 · 형태</th>
                      <th>농도 / 용매</th>
                      <th>보관조건 · 위치</th>
                      <th>수량</th>
                      <th>구매 / 유효</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, idx) => {
                      const brandCat = formatBrandCatalog(
                        row.input.manufacturer,
                        row.input.catalogNumber
                      );
                      return (
                        <tr key={`${row.rowNumber}-${idx}`}>
                          <td className="mono-num">{idx + 1}</td>
                          <td>
                            <div className="reagent-name-main">
                              {row.input.name}
                            </div>
                            {brandCat && (
                              <div className="reagent-brand-sub">{brandCat}</div>
                            )}
                            {row.warnings.length > 0 && (
                              <div className="csv-row-warning">
                                {row.warnings.join(' · ')}
                              </div>
                            )}
                          </td>
                          <td>
                            <div>{row.input.category || '—'}</div>
                            <div className="field-hint">
                              {row.input.form || '—'}
                            </div>
                          </td>
                          <td>
                            <div>
                              {formatConcentration(
                                row.input.concentrationValue,
                                row.input.concentrationUnit
                              )}
                            </div>
                            <div className="field-hint">
                              {row.input.solvent || '—'}
                            </div>
                          </td>
                          <td>
                            <div>{row.input.storageCondition || '—'}</div>
                            <div className="field-hint">
                              {row.input.location || '—'}
                            </div>
                          </td>
                          <td className="mono-num">
                            {formatQuantity(
                              row.input.quantityAmount,
                              row.input.quantityUnit
                            )}
                          </td>
                          <td className="mono-num">
                            <div>
                              {row.input.expiryDate
                                ? `유효 ${row.input.expiryDate}`
                                : ''}
                            </div>
                            <div className="field-hint">
                              {row.input.purchaseDate
                                ? `구매 ${row.input.purchaseDate}`
                                : !row.input.expiryDate
                                  ? '—'
                                  : ''}
                            </div>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="이 행 제외"
                              aria-label="행 제외"
                              disabled={importing}
                              onClick={() => removeRow(idx)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <span className="field-hint">
            기존 등록된 시약은 유지되며 새 항목만 추가됩니다.
          </span>
          <div className="modal-footer-right">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={importing}
              onClick={onClose}
            >
              취소
            </button>
            <button
              type="button"
              id="btn-confirm-csv-import"
              className="btn btn-primary"
              disabled={importing || rows.length === 0}
              onClick={handleConfirmImport}
            >
              {importing
                ? '등록 중...'
                : rows.length > 0
                  ? `${rows.length}건 일괄 등록 (ID 자동 발급)`
                  : '엑셀 또는 CSV 파일을 선택하세요'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

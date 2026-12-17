import {
  deleteDoc,
  doc,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  formatLabelId,
  type Reagent,
  type ReagentFormInput,
} from './types';

function getMemberName(user: User): string {
  const display = (user.displayName || '').trim();
  if (display) return display.slice(0, 100);
  const email = (user.email || '').trim();
  if (email) return email.split('@')[0].slice(0, 100);
  return '랩원';
}

function sanitizeDate(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function sanitizeNumber(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 1000) / 1000;
}

export async function createReagent(
  input: ReagentFormInput,
  user: User
): Promise<{ id: string; labelId: string }> {
  const counterRef = doc(db, 'counters', 'reagents');
  const memberName = getMemberName(user);

  try {
    const labelId = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextSeq = counterSnap.exists()
        ? Number(counterSnap.data().nextSeq || 1)
        : 1;
      const assignedLabelId = formatLabelId(nextSeq);
      const newDocRef = doc(db, 'reagents', assignedLabelId);

      tx.set(counterRef, {
        nextSeq: nextSeq + 1,
        lastLabelId: assignedLabelId,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      tx.set(newDocRef, {
        labelId: assignedLabelId,
        seqNumber: nextSeq,
        name: input.name.trim().slice(0, 120),
        category: input.category,
        form: input.form,
        concentrationValue: input.concentrationValue.trim().slice(0, 40),
        concentrationUnit: input.concentrationUnit.trim().slice(0, 30),
        solvent: input.solvent.trim().slice(0, 80),
        storageCondition: input.storageCondition,
        location: input.location.trim().slice(0, 120),
        quantityAmount: sanitizeNumber(input.quantityAmount),
        quantityUnit: input.quantityUnit.trim().slice(0, 30),
        purchaseDate: sanitizeDate(input.purchaseDate),
        expiryDate: sanitizeDate(input.expiryDate),
        memo: input.memo.trim().slice(0, 300),
        createdBy: user.uid,
        createdByName: memberName,
        createdAt: serverTimestamp(),
        updatedBy: user.uid,
        updatedByName: memberName,
        updatedAt: serverTimestamp(),
      });

      return assignedLabelId;
    });

    return { id: labelId, labelId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'reagents');
  }
}

export async function updateReagent(
  reagentId: string,
  input: ReagentFormInput,
  user: User
): Promise<void> {
  const ref = doc(db, 'reagents', reagentId);
  const memberName = getMemberName(user);

  try {
    await updateDoc(ref, {
      name: input.name.trim().slice(0, 120),
      category: input.category,
      form: input.form,
      concentrationValue: input.concentrationValue.trim().slice(0, 40),
      concentrationUnit: input.concentrationUnit.trim().slice(0, 30),
      solvent: input.solvent.trim().slice(0, 80),
      storageCondition: input.storageCondition,
      location: input.location.trim().slice(0, 120),
      quantityAmount: sanitizeNumber(input.quantityAmount),
      quantityUnit: input.quantityUnit.trim().slice(0, 30),
      purchaseDate: sanitizeDate(input.purchaseDate),
      expiryDate: sanitizeDate(input.expiryDate),
      memo: input.memo.trim().slice(0, 300),
      updatedBy: user.uid,
      updatedByName: memberName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reagents/${reagentId}`);
  }
}

export async function adjustReagentQuantity(
  reagent: Reagent,
  delta: number,
  user: User
): Promise<number> {
  const ref = doc(db, 'reagents', reagent.id);
  const nextAmount = sanitizeNumber(Math.max(0, reagent.quantityAmount + delta));
  const memberName = getMemberName(user);

  try {
    await updateDoc(ref, {
      quantityAmount: nextAmount,
      updatedBy: user.uid,
      updatedByName: memberName,
      updatedAt: serverTimestamp(),
    });
    return nextAmount;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reagents/${reagent.id}`);
  }
}

export async function deleteReagent(reagentId: string): Promise<void> {
  const ref = doc(db, 'reagents', reagentId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reagents/${reagentId}`);
  }
}

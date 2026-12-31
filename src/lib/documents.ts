import type { SupabaseClient } from '@supabase/supabase-js';
import type { DeadlineKind } from '../../supabase/functions/send-reminders/messages';
import { today } from './format';
import type { Page } from './photos';
import type { Member } from './supabase';

export type Kind = 'receipt' | 'invoice';
export type Visibility = 'shared' | 'private';
export type Role = Kind | 'product' | 'warranty_card';
/** Photos are shown in three groups. Receipt and invoice pages belong together. */
export type Group = 'main' | 'product' | 'warranty_card';

export interface StoredFile {
  id: string;
  role: Role;
  page: number;
  storage_path: string;
  mime_type: string;
}

export interface Deadline {
  kind: DeadlineKind;
  ends_on: string;
  is_calculated: boolean;
}

export interface Product {
  id: string;
  position: number;
  name: string;
  quantity: number;
  price: number | null;
  is_tracked: boolean;
  warranty_months: number | null;
  deadlines: Deadline[];
}

/** Everything a person can fill in or correct. */
export interface Details {
  kind: Kind;
  visibility: Visibility;
  shop: string | null;
  purchased_on: string | null;
  delivered_on: string | null;
  channel: 'shop' | 'online' | null;
  shop_return_days: number | null;
  currency: string;
  total: number | null;
  invoice_number: string | null;
  seller_nip: string | null;
  buyer_nip: string | null;
  is_company_purchase: boolean;
  buyer_id: string | null;
  paid_by_id: string | null;
  is_split: boolean;
}

export interface Doc extends Details {
  id: string;
  owner_id: string;
  household_id: string;
  status: 'draft' | 'confirmed';
  archived_at: string | null;
  /** The day someone chose to keep it active. */
  kept_on: string | null;
  created_at: string;
  files: StoredFile[];
  products: Product[];
}

/** A product as it is sent for saving. New products have no id yet. */
export type ProductInput = Pick<Product, 'name' | 'quantity' | 'price' | 'is_tracked' | 'warranty_months'> & { id?: string };

const BUCKET = 'documents';
const FIELDS = `id, owner_id, household_id, kind, visibility, status, shop, purchased_on, delivered_on, channel, shop_return_days,
  currency, total, invoice_number, seller_nip, buyer_nip, is_company_purchase, buyer_id, paid_by_id, is_split, archived_at, kept_on, created_at,
  files (id, role, page, storage_path, mime_type),
  products (id, position, name, quantity, price, is_tracked, warranty_months, deadlines (kind, ends_on, is_calculated))`;

export const groupOf = (role: Role): Group => (role === 'receipt' || role === 'invoice' ? 'main' : role);

export function filesIn(doc: Doc, group: Group): StoredFile[] {
  return doc.files.filter((f) => groupOf(f.role) === group).sort((a, b) => a.page - b.page);
}

const PAGE_SIZE = 500;

/** Loads everything the person may see, archived documents included. */
export async function listDocuments(client: SupabaseClient): Promise<Doc[]> {
  const docs: Doc[] = [];
  for (;;) {
    const { data, error } = await client
      .from('documents')
      .select(FIELDS)
      .order('created_at', { ascending: false })
      .order('id')
      .range(docs.length, docs.length + PAGE_SIZE - 1);
    if (error) throw error;
    const batch = data as unknown as Doc[];
    batch.forEach((doc) => doc.products.sort((a, b) => a.position - b.position));
    docs.push(...batch);
    if (batch.length < PAGE_SIZE) return docs;
  }
}

async function uploadPages(client: SupabaseClient, doc: Pick<Doc, 'id' | 'household_id'>, role: Role, first: number, pages: Page[]) {
  const saved: string[] = [];
  try {
    for (const [index, page] of pages.entries()) {
      const path = `${doc.household_id}/${doc.id}/${page.id}.${page.mime === 'application/pdf' ? 'pdf' : 'jpg'}`;
      const upload = await client.storage.from(BUCKET).upload(path, page.blob, { contentType: page.mime });
      if (upload.error) throw upload.error;
      saved.push(path);
      const { error } = await client.from('files').insert({
        document_id: doc.id,
        role,
        page: first + index,
        storage_path: path,
        mime_type: page.mime,
        size_bytes: page.blob.size,
      });
      if (error) throw error;
    }
  } catch (error) {
    // The last upload may have no record. Remove it so nothing is left behind.
    const last = saved.at(-1);
    if (last) {
      const { data } = await client.from('files').select('id').eq('storage_path', last).maybeSingle();
      if (!data) await client.storage.from(BUCKET).remove([last]);
    }
    throw error;
  }
}

/** Saves everything or nothing, so trying again never makes a second copy. */
export async function createDocument(
  client: SupabaseClient,
  me: Member,
  details: Pick<Details, 'kind' | 'visibility'>,
  pages: Page[],
): Promise<string> {
  const { data, error } = await client
    .from('documents')
    .insert({ ...details, household_id: me.household_id, owner_id: me.id })
    .select('id, household_id')
    .single();
  if (error) throw error;
  const doc = data as Pick<Doc, 'id' | 'household_id'>;
  try {
    await uploadPages(client, doc, details.kind, 1, pages);
  } catch (problem) {
    await deleteDocument(client, doc.id).catch(() => undefined);
    throw problem;
  }
  return doc.id;
}

export async function addPages(client: SupabaseClient, doc: Doc, group: Group, pages: Page[]): Promise<void> {
  const last = Math.max(0, ...filesIn(doc, group).map((f) => f.page));
  await uploadPages(client, doc, group === 'main' ? doc.kind : group, last + 1, pages);
}

export async function saveDetails(client: SupabaseClient, id: string, details: Details, products: ProductInput[]): Promise<void> {
  const { error } = await client.rpc('save_document', { target: id, details, items: products });
  if (error) throw error;
}

/** Changes one date by hand. Without a day, it goes back to the calculated one. */
export async function setDeadline(client: SupabaseClient, product: string, kind: DeadlineKind, day: string | null): Promise<void> {
  const { error } = await client.rpc('set_deadline', { product, deadline_kind: kind, day });
  if (error) throw error;
}

/** Saves a confirmed warranty length. The database works out the deadline. */
export async function setWarranty(client: SupabaseClient, product: string, months: number): Promise<void> {
  const { error } = await client.rpc('set_warranty', { product, months });
  if (error) throw error;
}

async function change(client: SupabaseClient, id: string, values: Partial<Pick<Doc, 'archived_at' | 'kept_on'>>) {
  const { error } = await client.from('documents').update(values).eq('id', id).select('id').single();
  if (error) throw error;
}

export const setArchived = (client: SupabaseClient, id: string, archived: boolean) =>
  change(client, id, { archived_at: archived ? new Date().toISOString() : null });

/** "Keep it active": the app stops asking until a later deadline passes. */
export const keepActive = (client: SupabaseClient, id: string) => change(client, id, { kept_on: today() });

export async function deleteDocument(client: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await client.from('files').select('storage_path').eq('document_id', id);
  if (error) throw error;
  const paths = (data as { storage_path: string }[]).map((f) => f.storage_path);
  if (paths.length > 0) {
    const removed = await client.storage.from(BUCKET).remove(paths);
    if (removed.error) throw removed.error;
  }
  const result = await client.from('documents').delete().eq('id', id).select('id').single();
  if (result.error) throw result.error;
}

/** Private links that stop working after ten minutes. */
export async function linksFor(client: SupabaseClient, files: StoredFile[]): Promise<Record<string, string>> {
  if (files.length === 0) return {};
  const { data, error } = await client.storage.from(BUCKET).createSignedUrls(files.map((f) => f.storage_path), 600);
  if (error) throw error;
  const links: Record<string, string> = {};
  for (const item of data) {
    const file = files.find((f) => f.storage_path === item.path);
    if (!file || !item.signedUrl) throw new Error('A file is missing');
    links[file.id] = item.signedUrl;
  }
  return links;
}

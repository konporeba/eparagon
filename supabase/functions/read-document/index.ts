// Reads one document, or its warranty card, with Claude and sends the result back to the app.
// It saves nothing itself: a person checks the result first.
import { Buffer } from 'node:buffer';
import { withSupabase } from 'npm:@supabase/server@1.10.0';
import {
  buildRequest,
  buildWarrantyRequest,
  checkReading,
  checkWarranty,
  explainFailure,
  type InputFile,
  type ReadProblem,
} from './reading.ts';

const problem = (name: ReadProblem, status: number) => Response.json({ problem: name }, { status });

export default {
  // Only signed-in people get in. ctx.supabase has the caller's own rights, so
  // the access rules decide which documents and photos it can reach.
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    const key = Deno.env.get('ANTHROPIC_API_KEY')?.trim();
    if (!key) return problem('setup', 503);

    const input = await request.json().catch(() => null);
    const id = input?.document;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return problem('not_found', 404);
    const isCard = input.part === 'warranty_card';

    const { data: files, error } = await ctx.supabase
      .from('files')
      .select('storage_path, mime_type, page')
      .eq('document_id', id)
      .in('role', isCard ? ['warranty_card'] : ['receipt', 'invoice'])
      .order('page')
      .limit(20);
    if (error) return problem('failed', 500);
    if (files.length === 0) return problem('not_found', 404);

    let products: { id: string; name: string }[] = [];
    let isCompany = false;
    if (isCard) {
      const found = await ctx.supabase
        .from('documents')
        .select('is_company_purchase, products (id, name, position)')
        .eq('id', id)
        .single();
      if (found.error) return problem('failed', 500);
      products = found.data.products.sort((a: { position: number }, b: { position: number }) => a.position - b.position);
      isCompany = found.data.is_company_purchase;
      if (products.length === 0) return problem('not_found', 404);
    }

    const start = await ctx.supabase.rpc('start_reading', { target: id });
    if (start.error) return problem('failed', 500);
    if (start.data === 'limit') return problem('limit', 429);
    if (start.data !== 'ok') return problem('not_found', 404);

    const parts: InputFile[] = [];
    for (const file of files) {
      const download = await ctx.supabase.storage.from('documents').download(file.storage_path);
      if (download.error) return problem('failed', 502);
      parts.push({ mime: file.mime_type, base64: Buffer.from(await download.data.arrayBuffer()).toString('base64') });
    }

    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(
          isCard ? buildWarrantyRequest(parts, products.map((p) => p.name), isCompany) : buildRequest(parts),
        ),
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) {
        const body = await response.text();
        // The error text describes the request, never the key or the photos.
        console.error('Claude refused the request', response.status, body.slice(0, 500));
        return problem(explainFailure(response.status, body), 502);
      }
      const message = await response.json();
      console.log('Reading done', JSON.stringify({ isCard, files: parts.length, stop: message.stop_reason, usage: message.usage }));
      const answer = message.content?.find((block: { type: string }) => block.type === 'text')?.text;
      if (message.stop_reason !== 'end_turn' || !answer) return problem('unreadable', 422);
      if (isCard) {
        const warranty = checkWarranty(JSON.parse(answer), products);
        return warranty ? Response.json({ warranty }) : problem('unreadable', 422);
      }
      const reading = checkReading(JSON.parse(answer));
      return reading ? Response.json({ reading }) : problem('unreadable', 422);
    } catch (failure) {
      console.error('Reading failed', failure instanceof Error ? failure.name : 'unknown');
      return problem('busy', 502);
    }
  }),
};

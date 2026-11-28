import type { SpendStore } from "./budget";

export interface FirestoreSpendOptions {
  projectId: string;
  databaseId?: string;
  /** Collection holding one document per account per day. Kept separate from any other app's data. */
  collection?: string;
  getToken: () => Promise<string>;
  fetch?: typeof fetch;
}

type FieldValue = { doubleValue?: number; integerValue?: string };

const num = (v: FieldValue | undefined): number => (v?.doubleValue ?? (v?.integerValue !== undefined ? Number(v.integerValue) : 0)) || 0;

/** Daily spend kept in Firestore, over its REST API (no extra SDK). */
export class FirestoreSpendStore implements SpendStore {
  private readonly db: string;
  private readonly collection: string;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly o: FirestoreSpendOptions) {
    this.db = `projects/${o.projectId}/databases/${o.databaseId ?? "(default)"}`;
    this.collection = o.collection ?? "sodsod-translate-spend";
    this.fetchFn = o.fetch ?? fetch;
  }

  private docName(accountId: string, day: string): string {
    const id = `${accountId}_${day}`.replace(/[^A-Za-z0-9_.-]+/g, "_");
    return `${this.db}/documents/${this.collection}/${id}`;
  }

  private async headers(): Promise<Record<string, string>> {
    return { authorization: `Bearer ${await this.o.getToken()}`, "content-type": "application/json" };
  }

  async load(accountId: string, day: string): Promise<{ usd: number; calls: number }> {
    const res = await this.fetchFn(`https://firestore.googleapis.com/v1/${this.docName(accountId, day)}`, {
      headers: await this.headers(),
    });
    if (res.status === 404) return { usd: 0, calls: 0 };
    if (!res.ok) throw new Error(`Firestore read failed: ${res.status}`);
    const doc = (await res.json()) as { fields?: { usd?: FieldValue; calls?: FieldValue } };
    return { usd: num(doc.fields?.usd), calls: num(doc.fields?.calls) };
  }

  async add(accountId: string, day: string, delta: { usd: number; calls: number }): Promise<void> {
    const res = await this.fetchFn(`https://firestore.googleapis.com/v1/${this.db}/documents:commit`, {
      method: "POST",
      headers: await this.headers(),
      body: JSON.stringify({
        writes: [
          {
            // An update with an empty mask creates the document if it is missing and changes nothing else.
            update: { name: this.docName(accountId, day) },
            updateMask: { fieldPaths: [] },
            updateTransforms: [
              { fieldPath: "usd", increment: { doubleValue: delta.usd } },
              { fieldPath: "calls", increment: { integerValue: String(delta.calls) } },
            ],
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`Firestore write failed: ${res.status}`);
  }
}

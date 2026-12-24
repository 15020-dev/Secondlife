import { useState } from 'react';
import { ArrowRight, Calculator, Info, Leaf, Loader2 } from 'lucide-react';
import { fetchWithAuth } from '../lib/api.ts';
import type { ImpactEstimateResult } from '../shared/intelligenceEngine.ts';

interface ImpactEstimatorApiResponse {
  estimate: ImpactEstimateResult;
  actualPlatformContext: {
    confirmedReuseCount: number;
    receivedCount: number;
    note: string;
  };
}

export function MaterialImpactEstimator() {
  const [materialGroup, setMaterialGroup] = useState<'ITEMS' | 'FOOD' | 'SERVICE'>('ITEMS');
  const [materialType, setMaterialType] = useState('Katun');
  const [quantity, setQuantity] = useState('20');
  const [unit, setUnit] = useState('meter');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImpactEstimatorApiResponse | null>(null);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Masukkan jumlah material lebih dari 0.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchWithAuth('/api/public/intelligence/impact-estimate', {
        method: 'POST',
        body: JSON.stringify({
          materialGroup,
          materialType: materialType.trim(),
          quantity: qtyNum,
          unit,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as ImpactEstimatorApiResponse & {
        error?: string;
      };
      if (!res.ok || !data.estimate) {
        setError(data.error || 'Belum dapat menghitung estimasi dampak.');
        return;
      }
      setResult(data);
    } catch {
      setError('Terjadi kendala saat menghitung estimasi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-[26px] border border-[#17675F]/12 bg-[#F4FAF8] p-5 sm:p-7">
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#17675F]">
            <Calculator className="h-4 w-4 text-[#287A70]" aria-hidden="true" />
            <span>Material Impact Estimator</span>
          </div>
          <h3 className="font-heading text-lg font-bold tracking-tight text-[#133A35] sm:text-xl">
            Perkirakan Potensi Pemanfaatan Ulang.
          </h3>
          <p className="text-xs leading-relaxed text-[#4B635E] sm:text-[13px]">
            Masukkan jenis dan jumlah material untuk melihat estimasi konservatif. Hasil dipisahkan dengan tegas antara <strong>estimasi potensi</strong> dan <strong>dampak aktual</strong> di database.
          </p>

          <form onSubmit={handleCalculate} className="space-y-3 pt-1">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-white p-1 ring-1 ring-[#17675F]/10">
              {[
                { key: 'ITEMS' as const, label: 'Tekstil' },
                { key: 'FOOD' as const, label: 'Organik' },
                { key: 'SERVICE' as const, label: 'Layanan' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    setMaterialGroup(opt.key);
                    if (opt.key === 'ITEMS') {
                      setMaterialType('Katun');
                      setUnit('meter');
                    } else if (opt.key === 'FOOD') {
                      setMaterialType('Organik');
                      setUnit('kg');
                    } else {
                      setMaterialType('Perbaikan');
                      setUnit('sesi');
                    }
                    setResult(null);
                  }}
                  className={`min-h-[36px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    materialGroup === opt.key
                      ? 'bg-[#17675F] text-white'
                      : 'text-[#4B635E] hover:text-[#17675F]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {materialGroup !== 'SERVICE' && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  value={materialType}
                  onChange={(e) => setMaterialType(e.target.value)}
                  placeholder="Jenis (mis. Katun)"
                  aria-label="Jenis material"
                  className="rounded-xl border border-[#17675F]/14 bg-white px-3 py-2 text-xs font-medium text-[#133A35] outline-none focus:border-[#17675F] sm:col-span-1"
                />
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Jumlah"
                  aria-label="Jumlah material"
                  className="rounded-xl border border-[#17675F]/14 bg-white px-3 py-2 text-xs font-medium text-[#133A35] tabular-nums outline-none focus:border-[#17675F]"
                />
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  aria-label="Satuan"
                  className="rounded-xl border border-[#17675F]/14 bg-white px-3 py-2 text-xs font-semibold text-[#17675F] outline-none focus:border-[#17675F]"
                >
                  <option value="meter">meter</option>
                  <option value="kg">kg</option>
                  <option value="gram">gram</option>
                  <option value="lembar">lembar</option>
                  <option value="potong">potong</option>
                </select>
              </div>
            )}

            {error && (
              <p className="text-xs font-semibold text-[#A11D38]">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full bg-[#17675F] px-5 py-2.5 text-xs font-semibold text-white transition-all hover:bg-[#287A70] disabled:opacity-65 sm:w-auto"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Menghitung...
                </>
              ) : (
                <>
                  Hitung Estimasi
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7">
          {!result ? (
            <div className="flex h-full min-h-[190px] flex-col items-start justify-center gap-3 rounded-2xl border border-[#17675F]/10 bg-white p-6">
              <Leaf className="h-6 w-6 text-[#287A70]" strokeWidth={1.7} />
              <p className="text-sm font-semibold text-[#133A35]">
                Transparansi Perhitungan
              </p>
              <p className="text-xs leading-relaxed text-[#4B635E]">
                Klik <strong>Hitung Estimasi</strong> untuk melihat kisaran potensi pengurangan material terbuang beserta asumsi faktor konversi berat yang digunakan. Satuan tanpa faktor konversi terverifikasi tidak akan dikarang.
              </p>
            </div>
          ) : (
            <div className="space-y-4 rounded-2xl border border-[#17675F]/12 bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#17675F]/10 pb-3">
                <span className="text-xs font-semibold text-[#17675F]">
                  Label: Estimasi Potensi (Bukan Data Audit Aktual)
                </span>
                <span className="text-[11px] font-medium text-[#5B726D] tabular-nums">
                  Terkonfirmasi DB: {result.actualPlatformContext.confirmedReuseCount} transaksi
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-[#F4FAF8] p-4">
                  <p className="text-[11px] font-medium text-[#4B635E]">
                    Estimasi Massa Material
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-[#17675F] tabular-nums">
                    {result.estimate.estimatedWeightKg !== null
                      ? `~${result.estimate.estimatedWeightKg.toLocaleString('id-ID')} kg`
                      : 'Tidak dikonversi'}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F6F3E9] p-4">
                  <p className="text-[11px] font-medium text-[#4B635E]">
                    Potensi Pengurangan (Konservatif 85%)
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-[#315D4D] tabular-nums">
                    {result.estimate.potentialWasteDivertedKg !== null
                      ? `~${result.estimate.potentialWasteDivertedKg.toLocaleString('id-ID')} kg`
                      : '—'}
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-[#3B524E]">
                {result.estimate.resourceReuseSummary}
              </p>

              <div className="space-y-1.5 border-t border-[#17675F]/10 pt-3 text-[11px] leading-relaxed text-[#4B635E]">
                <p className="inline-flex items-center gap-1.5 font-semibold text-[#133A35]">
                  <Info className="h-3.5 w-3.5 text-[#287A70]" />
                  Asumsi &amp; Batasan Perhitungan
                </p>
                <p>{result.estimate.conversionNote}</p>
                {result.estimate.assumptions.map((a) => (
                  <p key={a}>· {a}</p>
                ))}
                <p className="font-medium text-[#5B726D]">{result.estimate.disclaimer}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

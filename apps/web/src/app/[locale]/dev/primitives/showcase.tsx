'use client';

import { ShoppingBag } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { CellGrid } from '@/components/ui/cell-grid.tsx';
import { Chip } from '@/components/ui/chip.tsx';
import { Figure } from '@/components/ui/figure.tsx';
import { Kbd } from '@/components/ui/kbd.tsx';
import { Reveal } from '@/components/ui/reveal.tsx';
import { SearchField } from '@/components/ui/search-field.tsx';
import { Segmented } from '@/components/ui/segmented.tsx';
import { SwatchGroup } from '@/components/ui/swatch-group.tsx';
import { Tile, type TileColor } from '@/components/ui/tile.tsx';
import type { Tone } from '@/components/ui/tone.ts';
import { cx } from '@/lib/cx.ts';

// Dev-only page: plain strings are fine here; nothing on it ships to users.

const TILE_COLORS: readonly TileColor[] = ['ink', 'glacier', 'ink-soft', 'glacier-deep', 'racing', 'paper'];

const MATERIALS = [
  { id: 'pla', label: 'PLA Carbon', color: 'ink' },
  { id: 'petg', label: 'PETG Polar', color: 'paper' },
  { id: 'abs', label: 'ABS Glacier', color: 'glacier' },
  { id: 'tpu', label: 'TPU Racing', color: 'racing' },
] as const;
type Material = (typeof MATERIALS)[number]['id'];

const PRESETS = [
  { id: 'detail', label: 'Detail', sub: '0,12' },
  { id: 'standar', label: 'Standar', sub: '0,20' },
  { id: 'cepat', label: 'Cepat', sub: '0,24' },
  { id: 'kuat', label: 'Kuat', sub: '35 %' },
] as const;
type Preset = (typeof PRESETS)[number]['id'];

const CATEGORIES: ReadonlyArray<{ label: string; color: TileColor }> = [
  { label: 'Rumah & Dekorasi', color: 'ink' },
  { label: 'Organizer', color: 'glacier' },
  { label: 'Gadget', color: 'ink-soft' },
  { label: 'Mainan', color: 'glacier-deep' },
  { label: 'Hadiah', color: 'racing' },
];

const CHECKS = [
  'File valid',
  'Mesh rapat',
  'Muat di pelat',
  'Detail ≥ 2× nozzle',
  'Material didukung',
  'Slicing sukses',
];

const soft: Record<Tone, string> = {
  paper: 'text-ink-soft',
  glacier: 'text-glacier-ink',
  dark: 'text-paper/75',
};

/** Re-arms a short busy state, to show Button's loading state on click. */
function useBusy(ms = 1600) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setBusy(false), ms);
    return () => clearTimeout(timer);
  }, [busy, ms]);
  return [busy, () => setBusy(true)] as const;
}

function Note({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <p className={cx('font-mono text-[12px] leading-4 text-pretty', soft[tone])}>{children}</p>;
}

function Specimen({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      className={cx(
        '@container flex min-w-0 flex-col gap-5 py-6 sm:py-8 lg:px-8',
        tone === 'glacier'
          ? 'surface-glacier px-5 text-ink sm:px-8'
          : tone === 'dark'
            ? 'stage-dark px-5 text-paper sm:px-8'
            : 'pt-0 sm:pt-0 lg:pt-8',
      )}
    >
      <p
        className={cx(
          'font-mono text-[12px] leading-none tracking-[0.04em] uppercase lg:hidden',
          tone === 'glacier' ? 'text-glacier-ink' : tone === 'dark' ? 'text-glacier' : 'text-ink-soft',
        )}
      >
        {tone === 'glacier' ? 'Di atas glacier' : tone === 'dark' ? 'Di atas dark' : 'Di atas paper'}
      </p>
      {children}
    </div>
  );
}

function Row({
  name,
  signature,
  render,
}: {
  name: string;
  signature: string;
  render: (tone: Tone) => ReactNode;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="grid border-line border-t lg:grid-cols-[232px_minmax(0,1fr)_minmax(0,1fr)]"
    >
      <div className="flex flex-col gap-2 py-6 lg:py-8 lg:pr-8">
        <h2 id={headingId} className="text-[17px] font-bold leading-tight text-ink">
          {name}
        </h2>
        <p className="font-mono text-[12px] leading-5 text-ink-soft">{signature}</p>
      </div>
      <Specimen tone="paper">{render('paper')}</Specimen>
      <Specimen tone="glacier">{render('glacier')}</Specimen>
    </section>
  );
}

function ButtonSpecimen({ tone }: { tone: Tone }) {
  const [busy, startBusy] = useBusy();
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" tone={tone} size="lg" loading={busy} onClick={startBusy}>
          Pilih file
        </Button>
        <Button variant="secondary" tone={tone} size="lg">
          Coba file contoh
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" tone={tone}>
          <ShoppingBag strokeWidth={1.75} aria-hidden="true" />
          Keranjang
        </Button>
        <Button variant="secondary" tone={tone}>
          Masuk
        </Button>
        <Button variant="ghost" tone={tone} href="/">
          Buka library
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" tone={tone} loading>
          Memuat
        </Button>
        <Button variant="primary" tone={tone} disabled>
          Nonaktif
        </Button>
        <Button variant="secondary" tone={tone} disabled>
          Nonaktif
        </Button>
      </div>
      <Note tone={tone}>“Pilih file” memutar state loading 1,6 dtk saat diklik.</Note>
    </>
  );
}

function SearchSpecimen({ tone }: { tone: Tone }) {
  const [opened, setOpened] = useState(0);
  return (
    <>
      <SearchField
        tone={tone}
        placeholder="Cari model siap cetak…"
        onOpen={() => setOpened((n) => n + 1)}
        className="max-w-[380px]"
      />
      <Note tone={tone}>
        onOpen dipanggil{' '}
        <span className={tone === 'dark' ? 'text-glacier' : 'font-semibold text-ink'}>{opened}×</span>
      </Note>
    </>
  );
}

function SwatchSpecimen({ tone }: { tone: Tone }) {
  const [material, setMaterial] = useState<Material>('pla');
  return (
    <>
      <SwatchGroup
        tone={tone}
        label="Material & warna"
        options={MATERIALS}
        value={material}
        onChange={setMaterial}
      />
      <Note tone={tone}>Tab masuk ke pilihan aktif · panah memindah & memilih · Home/End</Note>
    </>
  );
}

function SegmentedSpecimen({ tone }: { tone: Tone }) {
  const [preset, setPreset] = useState<Preset>('standar');
  return (
    <Segmented
      tone={tone}
      label="Kualitas cetak"
      options={PRESETS}
      value={preset}
      onChange={setPreset}
      className="max-w-[464px]"
    />
  );
}

function FigureSpecimen({ tone }: { tone: Tone }) {
  return (
    <>
      <CellGrid tone={tone} cols={2} className="@md:grid-cols-[1fr_1fr_1.4fr]">
        <Figure tone={tone} label="Berat" value="41" unit="g" />
        <Figure tone={tone} label="Waktu mesin" value="2 j 18 m" />
        <Figure
          tone={tone}
          label="Harga / unit"
          value="Rp 38.500"
          emphasis
          className="col-span-2 @md:col-span-1"
        />
      </CellGrid>
      <CellGrid tone={tone} cols={2} className="@md:grid-cols-4">
        {CHECKS.map((check) => (
          <div key={check} className="flex items-center gap-2.5 px-3.5 py-3 text-[13px] leading-5">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-[3px] bg-ok" />
            {check}
          </div>
        ))}
      </CellGrid>
      <Note tone={tone}>Baris terakhir boleh tidak penuh · sel boleh span · kolom ikut lebar wadah</Note>
    </>
  );
}

function RevealSpecimen({ tone }: { tone: Tone }) {
  return (
    <>
      <CellGrid tone={tone} cols={3}>
        {(['ink', 'glacier', 'racing'] as const).map((color, i) => (
          <div key={color} className="px-4 py-5">
            <Reveal delay={i * 90}>
              <div className="flex flex-col gap-3">
                <Tile color={color} size={30} />
                <span className="text-[13px] font-semibold leading-5">Masuk ke {i + 1}</span>
              </div>
            </Reveal>
          </div>
        ))}
      </CellGrid>
      <Note tone={tone}>Terlihat tanpa JS · masuk saat di-scroll · diam saat reduced motion</Note>
    </>
  );
}

export function PrimitivesShowcase() {
  return (
    <main className="mx-auto max-w-[1440px] px-4 pt-10 pb-24 sm:px-10 lg:pt-16">
      <header className="flex max-w-[760px] flex-col gap-5 pb-10 lg:pb-14">
        <h1 className="display text-[44px] leading-[0.94] text-ink sm:text-[60px] lg:text-[72px]">
          Primitif <span className="text-racing">Plastix.</span>
        </h1>
        <p className="max-w-[60ch] text-[16px] leading-[1.6] text-ink-soft">
          Kosakata kontrol squircle 60-30-10 untuk beranda, panggung pelat, library, dan workspace upload.
          Setiap primitif tampil di atas paper Polar White dan panel Glacier Blue. Halaman ini hanya ada di
          development.
        </p>
      </header>

      <div
        aria-hidden="true"
        className="hidden font-mono text-[12px] leading-none tracking-[0.04em] uppercase lg:grid lg:grid-cols-[232px_minmax(0,1fr)_minmax(0,1fr)]"
      >
        <span className="py-3 text-ink-soft">Primitif</span>
        <span className="px-8 py-3 text-ink-soft">Di atas paper</span>
        <span className="bg-glacier px-8 py-3 text-glacier-ink">Di atas glacier</span>
      </div>

      <Row
        name="Button"
        signature="variant · tone · size · loading · href"
        render={(tone) => <ButtonSpecimen tone={tone} />}
      />
      <Row
        name="SearchField"
        signature="placeholder · onOpen · shortcut"
        render={(tone) => <SearchSpecimen tone={tone} />}
      />
      <Row
        name="Kbd"
        signature="children"
        render={(tone) => (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <Kbd tone={tone}>Ctrl K</Kbd>
              <Kbd tone={tone}>Esc</Kbd>
              <Kbd tone={tone}>Enter</Kbd>
              <Kbd tone={tone}>Tab</Kbd>
            </div>
            <p className="text-[14px] leading-6">
              Tekan <Kbd tone={tone}>Ctrl K</Kbd> untuk mencari model.
            </p>
          </>
        )}
      />
      <Row
        name="Tile"
        signature="color · size"
        render={(tone) => (
          <>
            <div className="flex flex-wrap gap-x-5 gap-y-4">
              {TILE_COLORS.map((color) => (
                <div key={color} className="flex flex-col items-center gap-2">
                  <Tile color={color} size={44} />
                  <span className={cx('font-mono text-[12px] leading-none', soft[tone])}>{color}</span>
                </div>
              ))}
            </div>
            <div className="flex items-end gap-3">
              {[18, 22, 30, 44, 64].map((size) => (
                <Tile key={size} color="racing" size={size} />
              ))}
            </div>
          </>
        )}
      />
      <Row
        name="Chip"
        signature="tileColor · href"
        render={(tone) => (
          <div className="flex flex-wrap gap-2.5">
            {CATEGORIES.map((category) => (
              <Chip key={category.label} tone={tone} tileColor={category.color} href="/">
                {category.label}
              </Chip>
            ))}
            <Chip tone={tone}>Tanpa tile</Chip>
          </div>
        )}
      />
      <Row
        name="SwatchGroup"
        signature="label · options{id, label, color} · value · onChange"
        render={(tone) => <SwatchSpecimen tone={tone} />}
      />
      <Row
        name="Segmented"
        signature="label · options{id, label, sub} · value · onChange"
        render={(tone) => <SegmentedSpecimen tone={tone} />}
      />
      <Row
        name="CellGrid + Figure"
        signature="cols · framed — label · value · unit · emphasis"
        render={(tone) => <FigureSpecimen tone={tone} />}
      />
      <Row name="Reveal" signature="delay" render={(tone) => <RevealSpecimen tone={tone} />} />
    </main>
  );
}

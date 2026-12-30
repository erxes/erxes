import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_MONO, FONT_SANS, type Palette } from './themes';
import type { TableSceneData } from './types';

const TableRowView = ({
  row,
  rowIndex,
  totalRows,
  columnCount,
  highlighted,
  palette,
}: {
  row: string[];
  rowIndex: number;
  totalRows: number;
  columnCount: number;
  highlighted: boolean;
  palette: Palette;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rise = spring({
    frame: Math.max(0, frame - 5 - rowIndex * 4),
    fps,
    config: { damping: 18, stiffness: 130 },
  });

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
        padding: '18px 26px',
        borderBottom: rowIndex < totalRows - 1 ? `1px solid ${palette.border}` : 'none',
        borderLeft: highlighted ? `4px solid ${palette.accent}` : '4px solid transparent',
        background: highlighted ? palette.accentSoft : 'transparent',
        fontFamily: FONT_SANS,
        fontSize: 21,
        fontWeight: highlighted ? 700 : 500,
        color: palette.ink,
        opacity: rise,
        transform: `translateX(${interpolate(rise, [0, 1], [-18, 0])}px)`,
      }}
    >
      {row.map((cell, cellIndex) => (
        <span
          key={`cell-${cellIndex}`}
          style={{
            textAlign: cellIndex === 0 ? 'left' : 'right',
            fontFamily: cellIndex === 0 ? FONT_SANS : FONT_MONO,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {cell}
        </span>
      ))}
    </div>
  );
};

export const TableScene = ({ scene, palette }: { scene: TableSceneData; palette: Palette }) => (
  <div
    style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 24 }}
  >
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <span
        style={{
          fontFamily: FONT_SANS,
          fontSize: 38,
          fontWeight: 700,
          letterSpacing: '-0.03em',
          color: palette.ink,
        }}
      >
        {scene.heading}
      </span>
      <span
        style={{
          padding: '6px 14px',
          borderRadius: 9999,
          border: `1px solid ${palette.border}`,
          background: palette.sunk,
          fontFamily: FONT_MONO,
          fontSize: 14,
          color: palette.muted,
        }}
      >
        {scene.rows.length} rows
      </span>
    </div>
    <div
      style={{
        borderRadius: 24,
        border: `1px solid ${palette.borderStrong}`,
        background: palette.surface,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${scene.columns.length}, minmax(0, 1fr))`,
          padding: '16px 26px',
          background: palette.sunk,
          borderBottom: `1px solid ${palette.border}`,
          fontFamily: FONT_MONO,
          fontSize: 14,
          fontWeight: 700,
          letterSpacing: '0.07em',
          textTransform: 'uppercase',
          color: palette.muted,
        }}
      >
        {scene.columns.map((col, index) => (
          <span key={`${col}-${index}`} style={{ textAlign: index === 0 ? 'left' : 'right' }}>
            {col}
          </span>
        ))}
      </div>
      {scene.rows.map((row, rowIndex) => (
        <TableRowView
          key={`row-${rowIndex}`}
          row={row}
          rowIndex={rowIndex}
          totalRows={scene.rows.length}
          columnCount={scene.columns.length}
          highlighted={scene.highlightRow === rowIndex + 1}
          palette={palette}
        />
      ))}
    </div>
  </div>
);

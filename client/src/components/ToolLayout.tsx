interface ToolLayoutProps {
  title: string;
  description?: string;
  /** Full-width row above the columns. For transport controls that stay put. */
  topPanel?: React.ReactNode;
  leftPanel: React.ReactNode;
  rightPanel?: React.ReactNode;
  children?: React.ReactNode;
}

export default function ToolLayout({
  title,
  description,
  topPanel,
  leftPanel,
  rightPanel,
  children,
}: ToolLayoutProps) {
  return (
    <div className="container mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-6 max-w-[1920px]">
      {/* Header */}
      <div className="mb-4 sm:mb-6">
        <h1
          className="text-2xl sm:text-3xl font-bold mb-1 sm:mb-2"
          data-testid="page-title"
        >
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-sm text-muted-foreground">
            {description}
          </p>
        )}
      </div>

      {/* Full-width row above the columns */}
      {topPanel && (
        <div className="mb-4 space-y-3 sm:mb-6 sm:space-y-4">{topPanel}</div>
      )}

      {/* Two-column layout. Without a right panel the left one takes the
          whole width rather than sitting in a half-width column. */}
      <div
        className={`grid grid-cols-1 gap-4 sm:gap-6 ${
          rightPanel ? 'lg:grid-cols-2' : ''
        }`}
      >
        {/* Left column - Controls */}
        <div className="space-y-3 sm:space-y-4">{leftPanel}</div>

        {/* Right column - Info/Visualizations */}
        {rightPanel && (
          <div className="space-y-3 sm:space-y-4">{rightPanel}</div>
        )}
      </div>

      {/* Full-width content below if provided */}
      {children && <div className="mt-4 sm:mt-6">{children}</div>}
    </div>
  );
}

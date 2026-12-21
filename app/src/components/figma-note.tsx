export function FigmaNote() {
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
      <p className="mb-1 font-medium text-foreground">Besides the link, we will also need:</p>
      <ul className="list-disc space-y-0.5 pl-4">
        <li>The link to the exact frame or page (right-click it in Figma, then Copy link to selection).</li>
        <li>Figma access: click Connect Figma in Settings, and make sure that Figma account can open the file.</li>
        <li>A backup of the design: upload a .fig file, PDF or screenshots for each page and for mobile/tablet views.</li>
        <li>Fonts and brand details: font names or files, logo files, and any brand guidelines (put these in the description).</li>
        <li>To build the site: a WordPress staging site with Elementor Pro, connected on this project&apos;s page under WordPress site (never use the live site).</li>
      </ul>
    </div>
  );
}

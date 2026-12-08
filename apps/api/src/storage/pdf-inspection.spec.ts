import { deflateSync } from 'node:zlib';
import { inspectPdf, safeFileName } from './pdf-inspection';

const pdf = (body: string) => Buffer.from(`%PDF-1.7\n${body}\n%%EOF`);

describe('contrôle des PDF', () => {
  it('accepte un PDF simple', () => {
    expect(inspectPdf(pdf('1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj'))).toBeNull();
  });

  it('refuse un fichier qui n’est pas un PDF, quel que soit son nom', () => {
    expect(inspectPdf(Buffer.from('MZ\x90\x00 exécutable'))).toBe('not_pdf');
    expect(inspectPdf(Buffer.from('<html>%PDF-</html>'.padStart(2000, ' ')))).toBe('not_pdf');
  });

  it('refuse les éléments actifs', () => {
    expect(inspectPdf(pdf('<< /S /JavaScript /JS (app.alert(1)) >>'))).toBe('active_content');
    expect(inspectPdf(pdf('<< /OpenAction 5 0 R >>'))).toBe('active_content');
    expect(inspectPdf(pdf('<< /Type /EmbeddedFile >>'))).toBe('active_content');
  });

  it('décode les noms masqués par des séquences #xx', () => {
    expect(inspectPdf(pdf('<< /S /J#61vaScript /J#53 (app.alert(1)) >>'))).toBe('active_content');
    expect(inspectPdf(pdf('<< /#4F#70#65#6EAction 5 0 R >>'))).toBe('active_content');
  });

  it('contrôle les dictionnaires rangés dans un flux d’objets compressé', () => {
    const objStm = (objects: string) =>
      Buffer.concat([
        Buffer.from(
          '%PDF-1.7\n3 0 obj << /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode >>\nstream\n',
        ),
        deflateSync(Buffer.from(objects)),
        Buffer.from('\nendstream\nendobj\n%%EOF'),
      ]);
    expect(inspectPdf(objStm('5 0 << /S /JavaScript /JS (app.alert(1)) >>'))).toBe(
      'active_content',
    );
    expect(inspectPdf(objStm('5 0 << /Type /Page /Parent 2 0 R >>'))).toBeNull();
  });

  it('refuse un flux d’objets illisible', () => {
    const body = '3 0 obj << /Type /ObjStm /Filter /LZWDecode >>\nstream\nxyz\nendstream';
    expect(inspectPdf(pdf(body))).toBe('active_content');
  });

  it('ne confond pas un marqueur avec un nom plus long', () => {
    expect(inspectPdf(pdf('<< /JSONData 1 /AAPL 2 >>'))).toBeNull();
  });
});

describe('nom de fichier', () => {
  it('retire chemin, caractères dangereux et force l’extension .pdf', () => {
    expect(safeFileName('C:\\Users\\a\\Offre "RH".PDF')).toBe('Offre RH.pdf');
    expect(safeFileName('../../etc/passwd')).toBe('passwd.pdf');
    expect(safeFileName('   ')).toBe('document.pdf');
  });
});

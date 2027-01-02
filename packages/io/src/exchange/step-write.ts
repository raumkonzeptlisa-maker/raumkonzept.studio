import type { ExchangePart, Point3 } from '@interior-studio/core';
import { Int, StepText, Typed, Word, type Ref } from './step-text';

export interface StepPart extends Pick<ExchangePart, 'solids'> {
  name: string;
}

const minus = (a: Point3, b: Point3): Point3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point3, b: Point3): Point3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Point3): Point3 => {
  const size = Math.hypot(...a);
  return [a[0] / size, a[1] / size, a[2] / size];
};

/**
 * STEP nach AP214 in Millimetern: eine Baugruppe mit einem benannten Teil je Bauteil. Alle Körper
 * haben ebene Flächen und sind geschlossen.
 */
export function writeStep(parts: readonly StepPart[], title: string, at: string): string {
  const file = new StepText();
  const truth = new Word('T');
  const point = (at: Point3) => file.once('CARTESIAN_POINT', '', at);
  const direction = (values: Point3) => file.once('DIRECTION', '', values);

  const application = file.add(
    'APPLICATION_CONTEXT',
    'core data for automotive mechanical design processes',
  );
  file.add(
    'APPLICATION_PROTOCOL_DEFINITION',
    'international standard',
    'automotive_design',
    new Int(2000),
    application,
  );
  const length = file.addMixed([
    ['LENGTH_UNIT'],
    ['NAMED_UNIT', undefined],
    ['SI_UNIT', new Word('MILLI'), new Word('METRE')],
  ]);
  const angle = file.addMixed([
    ['NAMED_UNIT', undefined],
    ['PLANE_ANGLE_UNIT'],
    ['SI_UNIT', null, new Word('RADIAN')],
  ]);
  const space = file.addMixed([
    ['NAMED_UNIT', undefined],
    ['SI_UNIT', null, new Word('STERADIAN')],
    ['SOLID_ANGLE_UNIT'],
  ]);
  const precision = file.add(
    'UNCERTAINTY_MEASURE_WITH_UNIT',
    new Typed('LENGTH_MEASURE', 0.001),
    length,
    'distance_accuracy_value',
    '',
  );
  const context = file.addMixed([
    ['GEOMETRIC_REPRESENTATION_CONTEXT', new Int(3)],
    ['GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT', [precision]],
    ['GLOBAL_UNIT_ASSIGNED_CONTEXT', [length, angle, space]],
    ['REPRESENTATION_CONTEXT', '', ''],
  ]);
  const productContext = file.add('PRODUCT_CONTEXT', '', application, 'mechanical');
  const definitionContext = file.add(
    'PRODUCT_DEFINITION_CONTEXT',
    'part definition',
    application,
    'design',
  );
  const origin = file.add(
    'AXIS2_PLACEMENT_3D',
    '',
    point([0, 0, 0]),
    direction([0, 0, 1]),
    direction([1, 0, 0]),
  );
  const product = (key: string, name: string) => {
    const made = file.add('PRODUCT', key, name, '', [productContext]);
    file.add('PRODUCT_RELATED_PRODUCT_CATEGORY', 'part', null, [made]);
    const version = file.add('PRODUCT_DEFINITION_FORMATION', '', '', made);
    const definition = file.add('PRODUCT_DEFINITION', 'design', '', version, definitionContext);
    return { definition, shape: file.add('PRODUCT_DEFINITION_SHAPE', '', '', definition) };
  };

  const solidOf = ({ points, faces }: StepPart['solids'][number]['mesh'], name: string): Ref => {
    const vertices = points.map((at) => file.once('VERTEX_POINT', '', point(at)));
    const edges = new Map<string, { edge: Ref; from: number }>();
    const edgeOf = (from: number, to: number): Ref => {
      const key = from < to ? `${from},${to}` : `${to},${from}`;
      let known = edges.get(key);
      if (!known) {
        const along = minus(points[to]!, points[from]!);
        const line = file.add(
          'LINE',
          '',
          point(points[from]!),
          file.add('VECTOR', '', direction(unit(along)), 1),
        );
        known = {
          edge: file.add('EDGE_CURVE', '', vertices[from]!, vertices[to]!, line, truth),
          from,
        };
        edges.set(key, known);
      }
      const forward = new Word(known.from === from ? 'T' : 'F');
      return file.add('ORIENTED_EDGE', '', undefined, undefined, known.edge, forward);
    };
    const shell = faces.map((rings) => {
      const outer = rings[0]!;
      const loops = rings.map((ring, i) => {
        const loop = file.add(
          'EDGE_LOOP',
          '',
          ring.map((from, k) => edgeOf(from, ring[(k + 1) % ring.length]!)),
        );
        return file.add(i === 0 ? 'FACE_OUTER_BOUND' : 'FACE_BOUND', '', loop, truth);
      });
      const first = points[outer[0]!]!;
      // Summe über alle Ecken, damit drei Punkte auf einer Linie nicht stören.
      const normal = outer.reduce<Point3>(
        (sum, index, k) => {
          const part = cross(
            minus(points[index]!, first),
            minus(points[outer[(k + 1) % outer.length]!]!, first),
          );
          return [sum[0] + part[0], sum[1] + part[1], sum[2] + part[2]];
        },
        [0, 0, 0],
      );
      const plane = file.add(
        'PLANE',
        '',
        file.add(
          'AXIS2_PLACEMENT_3D',
          '',
          point(first),
          direction(unit(normal)),
          direction(unit(minus(points[outer[1]!]!, first))),
        ),
      );
      return file.add('ADVANCED_FACE', '', loops, plane, truth);
    });
    return file.add('MANIFOLD_SOLID_BREP', name, file.add('CLOSED_SHELL', '', shell));
  };
  const styles: Ref[] = [];
  const paint = (solid: Ref, color: string, opacity: number) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
    const rgb = file.once('COLOUR_RGB', '', r!, g!, b!);
    const fill = file.once('FILL_AREA_STYLE', '', [file.once('FILL_AREA_STYLE_COLOUR', '', rgb)]);
    const looks = [file.once('SURFACE_STYLE_FILL_AREA', fill)];
    if (opacity < 1)
      looks.push(
        file.once('SURFACE_STYLE_RENDERING_WITH_PROPERTIES', new Word('NORMAL_SHADING'), rgb, [
          file.once('SURFACE_STYLE_TRANSPARENT', 1 - opacity),
        ]),
      );
    const usage = file.once(
      'SURFACE_STYLE_USAGE',
      new Word('BOTH'),
      file.once('SURFACE_SIDE_STYLE', '', looks),
    );
    const assignment = file.once('PRESENTATION_STYLE_ASSIGNMENT', [usage]);
    styles.push(file.add('STYLED_ITEM', 'color', [assignment], solid));
  };

  const assembly = product('0', title);
  const places = parts.map(() =>
    file.add(
      'AXIS2_PLACEMENT_3D',
      '',
      point([0, 0, 0]),
      direction([0, 0, 1]),
      direction([1, 0, 0]),
    ),
  );
  const whole = file.add('SHAPE_REPRESENTATION', title, [origin, ...places], context);
  file.add('SHAPE_DEFINITION_REPRESENTATION', assembly.shape, whole);
  parts.forEach(({ name, solids }, i) => {
    const part = product(String(i + 1), name);
    const items = solids.map(({ mesh, color, opacity }) => {
      const solid = solidOf(mesh, name);
      paint(solid, color, opacity);
      return solid;
    });
    const representation = file.add(
      'ADVANCED_BREP_SHAPE_REPRESENTATION',
      name,
      [origin, ...items],
      context,
    );
    file.add('SHAPE_DEFINITION_REPRESENTATION', part.shape, representation);
    const use = file.add(
      'NEXT_ASSEMBLY_USAGE_OCCURRENCE',
      String(i + 1),
      name,
      '',
      assembly.definition,
      part.definition,
      null,
    );
    const transformation = file.add('ITEM_DEFINED_TRANSFORMATION', '', '', origin, places[i]!);
    const relation = file.addMixed([
      ['REPRESENTATION_RELATIONSHIP', '', '', representation, whole],
      ['REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION', transformation],
      ['SHAPE_REPRESENTATION_RELATIONSHIP'],
    ]);
    file.add(
      'CONTEXT_DEPENDENT_SHAPE_REPRESENTATION',
      relation,
      file.add('PRODUCT_DEFINITION_SHAPE', 'Placement', '', use),
    );
  });
  file.add('MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION', '', styles, context);
  return file.finish({
    description: [title],
    name: `${title}.step`,
    at,
    schema: 'AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }',
  });
}

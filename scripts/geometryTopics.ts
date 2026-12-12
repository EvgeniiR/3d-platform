import type { LibraryTask } from '../src/tasks/library';
import type { AppLocale } from '../src/i18n/locale';
import type { Topic } from './problemPages';

type Guide = [name: string, summary: string, first: string, second: string];

interface Lesson {
  slug: string;
  matches: (task: LibraryTask) => boolean;
  ru: Guide;
  en: Guide;
}

const templates =
  (...ids: string[]) =>
  (task: LibraryTask) =>
    ids.includes(task.template.id);
const kinds =
  (...ids: LibraryTask['kind'][]) =>
  (task: LibraryTask) =>
    ids.includes(task.kind);

export const lessons: Lesson[] = [
  {
    slug: 'templates',
    matches: kinds('segment-length', 'solid-surface-area', 'solid-volume'),
    ru: [
      'Шаблоны фигур для стереометрии — 3D-чертежи онлайн',
      'Выберите заготовку для чертежа куба, призмы, пирамиды или тела вращения. На рисунках видимые рёбра показаны сплошными линиями, скрытые — штриховыми.',
      'Откройте доску и выберите фигуру в поле «Заготовка». Задайте размеры. Например, для прямоугольного параллелепипеда задайте длину, ширину и высоту.',
      'Поверните фигуру так, чтобы нужные вершины не закрывали друг друга. Перед построением диагонали покажите, какие вершины принадлежат одной грани.',
    ],
    en: [
      'Solid geometry drawing templates for 3D shapes',
      'Choose a template for a cube, prism, pyramid or solid of revolution. Solid lines mark visible edges and dashed lines mark hidden ones.',
      'Open the board, choose a figure in the Template field and set its dimensions. For a rectangular box, enter its length, width and height.',
      'Rotate the drawing until the vertices you need are distinct. Before drawing a diagonal, show which vertices lie on the same face.',
    ],
  },
  {
    slug: 'solutions',
    matches: kinds('segment-length', 'distance-skew-lines', 'distance-point-plane', 'angle-line-plane'),
    ru: [
      'Решение задач по стереометрии с чертежом',
      'Как выбрать вспомогательный отрезок? Найдите диагональ прямоугольного параллелепипеда с рёбрами 3, 4 и 12. Разбейте задачу на два плоских треугольника.',
      'Выберите основание со сторонами 3 и 4. Проведите диагональ основания. По теореме Пифагора её длина равна √(3² + 4²) = 5.',
      'Через конец диагонали проведите боковое ребро длины 12. Оно перпендикулярно плоскости основания. Гипотенуза второго треугольника и есть диагональ параллелепипеда. Её длина равна √(5² + 12²) = 13.',
    ],
    en: [
      'Solving solid geometry problems with diagrams',
      'How do you choose an auxiliary line? Find the space diagonal of a rectangular box with edges 3, 4 and 12 by working with two right triangles.',
      'Choose a base with sides 3 and 4. Draw a diagonal across it. By the Pythagorean theorem, its length is √(3² + 4²) = 5.',
      'From one endpoint of this diagonal follow the edge of length 12. It is perpendicular to the base plane. The space diagonal is the hypotenuse of this second triangle and has length √(5² + 12²) = 13.',
    ],
  },
  {
    slug: 'sections',
    matches: kinds('section', 'section-kind', 'construct-section', 'construct-parallel-sections'),
    ru: [
      'Построение сечений многогранников онлайн',
      'Как построить сечение куба, призмы или пирамиды по трём точкам? Проследите, как секущая плоскость переходит с одной грани на соседнюю.',
      'Найдите две точки сечения в одной грани. Проведите через них прямую и отметьте её пересечения с рёбрами этой грани.',
      'На параллельных гранях сравните направления следов плоскости. Продолжите построение до замыкания контура и рассмотрите сечение в натуральную величину.',
    ],
    en: [
      'Cross sections of 3D shapes',
      'Construct a plane section of a cube, prism or pyramid through three points. Follow the cutting plane from one face to the next.',
      'Find two points of the section on one face. Draw the line through them and mark where it meets the edges of the face.',
      'Compare the directions of the traces on parallel faces. Close the polygon and look at the true shape of the cross section.',
    ],
  },
  {
    slug: 'nets',
    matches: (t) =>
      templates('cube', 'box', 'prism', 'pyramid', 'tetrahedron')(t) && kinds('solid-surface-area', 'triangle-area', 'segment-length')(t),
    ru: [
      'Развёртки многогранников в 3D',
      'Как соотносятся грани куба, призмы и пирамиды с их развёрткой? Разверните модель и проследите за одним ребром при складывании.',
      'На пространственном чертеже выберите грань и назовите соседние с ней грани. Предскажите, какие из них останутся рядом после разреза.',
      'Откройте развёртку. Найдите обе копии разрезанного ребра по обозначениям вершин. Сравните длины отрезков на одной грани до и после складывания.',
    ],
    en: [
      'Interactive nets of 3D shapes',
      'Unfold a cube, prism or pyramid. Track an edge as the net folds back into a solid and identify which faces meet.',
      'Pick a face in the 3D view and name the adjacent faces. Predict which ones will still share an edge in the net.',
      'Open the net and use vertex labels to find both copies of a cut edge. Compare distances within one face before and after folding.',
    ],
  },
  {
    slug: 'projections',
    matches: (t) => t.topic === 'projections' || t.kind === 'construct-projection' || t.kind === 'angle-line-plane',
    ru: [
      'Ортогональная проекция на плоскость',
      'Рассмотрите фигуру со стороны грани и постройте проекцию наклонной. Проверьте, какой угол на плоском чертеже можно измерить без искажения.',
      'Опустите перпендикуляры из концов отрезка на выбранную плоскость. Если один конец лежит в плоскости, он совпадает со своей проекцией.',
      'Сравните полученный отрезок с исходным. Обсудите, когда длина сохраняется и когда проекция превращается в точку.',
    ],
    en: [
      'Orthogonal projection onto a plane',
      'View a solid along a face normal and construct the projection of a slanted segment. Discuss which angles appear in their true size.',
      'Drop perpendiculars from the endpoints to the plane. An endpoint on the plane is its own projection.',
      'Compare the projected length with the original. When is the length preserved? When does the segment project to a single point?',
    ],
  },
  {
    slug: 'cube',
    matches: templates('cube'),
    ru: [
      'Куб в 3D — диагонали, сечения и углы',
      'Исследуйте диагонали граней и пространственные диагонали куба. Разберите задачи на углы и сечения с изменяемой длиной ребра.',
      'Соедините противоположные вершины одной грани, затем противоположные вершины куба. Покажите прямоугольный треугольник, связывающий эти две диагонали.',
      'Удвойте ребро. Предложите классу объяснить, что происходит с длинами диагоналей, площадью сечения через те же середины рёбер и величинами углов.',
    ],
    en: [
      'Cube diagonals, angles and cross sections',
      'Explore face and space diagonals of a cube. Use an adjustable edge length to compare angles and plane sections.',
      'Join opposite vertices of a face and then opposite vertices of the cube. Identify the right triangle containing both diagonals.',
      'Double the edge length. What happens to the diagonals, to the area of a section through corresponding midpoints and to the angles?',
    ],
  },
  {
    slug: 'prism',
    matches: templates('prism', 'general-prism', 'trapezoid-prism'),
    ru: [
      'Призма — построение и задачи на объём',
      'Сравните прямую и наклонную призмы. Найдите высоту, диагонали и сечения в задачах с треугольным и многоугольным основанием.',
      'Выберите два основания и проведите из вершины одного перпендикуляр к плоскости другого. Сравните высоту с боковым ребром.',
      'Найдите площадь основания. Объясните, почему произведение этой площади на высоту определяет объём и для наклонной призмы.',
    ],
    en: [
      'Prisms, cross sections and volume',
      'Compare right and oblique prisms. Find heights, diagonals and sections of prisms with triangular and polygonal bases.',
      'Identify the two bases. Drop a perpendicular from a vertex of one to the plane of the other and compare its length with a lateral edge.',
      'Find the base area. Explain why multiplying it by the perpendicular height gives the volume even for an oblique prism.',
    ],
  },
  {
    slug: 'pyramid',
    matches: templates('pyramid', 'frustum-pyramid', 'parallelogram-pyramid', 'general-triangular-pyramid', 'empty'),
    ru: [
      'Пирамида — высота, апофема и сечения',
      'На модели правильной пирамиды сравните высоту и апофему. Рассмотрите сечение плоскостью, параллельной основанию, и задачи об объёме.',
      'Проведите высоту из вершины правильной пирамиды и соедините вершину с серединой стороны основания. Найдите катеты полученного прямоугольного треугольника.',
      'Проведите плоскость через середину бокового ребра параллельно основанию. Сравните стороны и площади подобных многоугольников.',
    ],
    en: [
      'Pyramid height, slant height and cross sections',
      'Compare the perpendicular and slant heights of a regular pyramid. Explore sections parallel to the base and solve volume problems.',
      'Draw the altitude of a regular pyramid and join the apex to the midpoint of a base edge. Identify the legs of the resulting right triangle.',
      'Cut parallel to the base through the midpoint of a lateral edge. Compare the sides and areas of the similar polygons.',
    ],
  },
  {
    slug: 'tetrahedron',
    matches: templates('tetrahedron', 'general-tetrahedron'),
    ru: [
      'Тетраэдр — сечения и скрещивающиеся прямые',
      'Постройте сечение тетраэдра и исследуйте взаимное расположение противоположных рёбер. Сравните правильный и произвольный тетраэдры.',
      'Выберите два ребра без общей вершины. Чтобы определить угол между ними, проведите через точку одного прямую, параллельную второму.',
      'Соедините середины рёбер, выходящих из одной вершины. Сопоставьте полученный треугольник с противоположной гранью.',
    ],
    en: [
      'Tetrahedra, plane sections and skew lines',
      'Construct a section of a tetrahedron and examine opposite edges. Compare a regular tetrahedron with a general one.',
      'Choose edges with no common vertex. To measure their angle, draw a parallel to one through a point of the other.',
      'Join the midpoints of the three edges from a vertex. Compare this triangle with the opposite face.',
    ],
  },
  {
    slug: 'parallelepiped',
    matches: templates('box', 'parallelepiped'),
    ru: [
      'Прямоугольный параллелепипед и его диагонали',
      'Постройте прямоугольный параллелепипед по трём измерениям и найдите длину его диагонали. Сравните с общим случаем.',
      'На прямоугольном основании выразите диагональ через две стороны по теореме Пифагора. Найдите треугольник с этой диагональю и вертикальным ребром.',
      'Обсудите, какая перпендикулярность нужна для второго применения теоремы и почему её следует проверить в произвольном параллелепипеде.',
    ],
    en: [
      'Rectangular prisms and space diagonals',
      'Build a rectangular box from three dimensions and find its space diagonal. Compare it with a general parallelepiped.',
      'Use the Pythagorean theorem to find a base diagonal. Locate the triangle formed by this diagonal and a vertical edge.',
      'Which right angle makes the second use of the theorem possible? Check whether that angle is still right in a general parallelepiped.',
    ],
  },
  {
    slug: 'octahedron',
    matches: templates('octahedron'),
    ru: [
      'Правильный октаэдр — сечения и объём',
      'Рассмотрите правильный октаэдр как две пирамиды с общим основанием. Исследуйте его симметрию и углы между гранями.',
      'Выберите пару противоположных вершин. Найдите квадрат, вершинами которого служат остальные четыре вершины октаэдра.',
      'Проследите, как диагональ октаэдра проходит через центр квадрата. Свяжите высоты двух пирамид с этой диагональю.',
    ],
    en: [
      'Regular octahedron sections and volume',
      'View a regular octahedron as two pyramids sharing a base. Explore its symmetry and the angles between its faces.',
      'Choose two opposite vertices. Locate the square formed by the four remaining vertices.',
      'Trace the diagonal through the centre of this square. Relate the heights of the two pyramids to that diagonal.',
    ],
  },
  {
    slug: 'round-solids',
    matches: templates('cylinder', 'cone', 'frustum-cone', 'sphere'),
    ru: [
      'Цилиндр, конус и шар — объёмы и площади',
      'Рассмотрите осевые сечения цилиндра и конуса и сечения шара. Найдите радиус, площадь поверхности или объём с точным значением через π.',
      'Сравните осевые сечения прямого кругового цилиндра и прямого кругового конуса. Найдите диаметр основания и высоту на каждом чертеже.',
      'Для шара проведите радиус к точке окружности сечения. Вместе с расстоянием от центра до плоскости и радиусом сечения он образует прямоугольный треугольник при ненулевом расстоянии.',
    ],
    en: [
      'Cylinders, cones and spheres',
      'Compare axial sections of cylinders and cones with plane sections of spheres. Find radii, surface areas and volumes in terms of π.',
      'Compare axial sections of a right circular cylinder and a right circular cone. Locate the base diameter and the height in each.',
      'For a noncentral section of a sphere, join the centre to a point on the section circle. This radius, the perpendicular to the plane and the circle radius form a right triangle.',
    ],
  },
  {
    slug: 'angles',
    matches: kinds('angle-lines', 'angle-line-plane', 'angle-planes', 'dihedral-edge'),
    ru: [
      'Углы между прямыми и плоскостями в пространстве',
      'Найдите угол между скрещивающимися прямыми, угол прямой с плоскостью или линейный угол двугранного угла на 3D-чертеже.',
      'Для наклонной постройте её ортогональную проекцию на плоскость. Сравните искомый угол с углом между наклонной и перпендикуляром.',
      'Для двугранного угла проведите в обеих гранях из одной точки ребра перпендикулярные ему лучи. Проверьте, какой из смежных углов требуется найти.',
    ],
    en: [
      'Angles between lines and planes in 3D',
      'Find the angle between skew lines, the inclination of a line to a plane or the angle inside a dihedral wedge.',
      'Project a slanted line orthogonally onto the plane. Compare its inclination with its angle to a normal.',
      'For a dihedral angle, choose a point on the common edge. Draw a ray in each face perpendicular to the edge and check which supplementary angle is required.',
    ],
  },
  {
    slug: 'distances',
    matches: kinds('distance-point-line', 'distance-point-plane', 'distance-skew-lines'),
    ru: [
      'Расстояние от точки до плоскости и между прямыми',
      'Постройте перпендикуляр к плоскости или общий перпендикуляр скрещивающихся прямых. Разберите задачи на расстояния в пространстве.',
      'Перед вычислениями назовите обе точки отрезка, длина которого нужна. Основание перпендикуляра к плоскости грани может оказаться вне грани.',
      'Для двух скрещивающихся прямых проверьте перпендикулярность каждой из них найденному отрезку. Поверните модель и объясните, почему длина отрезка не меняется.',
    ],
    en: [
      'Point-to-plane distance and skew lines',
      'Construct a perpendicular to a plane or a common perpendicular to two skew lines. Work through distance problems in space.',
      'Identify the endpoints of the distance segment. The foot of a perpendicular to the plane of a face can lie outside the face.',
      'For skew lines, check that the segment is perpendicular to both lines. Rotate the model and explain why its length stays fixed.',
    ],
  },
  {
    slug: 'volumes',
    matches: kinds('solid-volume', 'tetrahedron-volume', 'volume-ratio', 'solid-surface-area', 'triangle-area'),
    ru: [
      'Задачи на объёмы и площади в стереометрии',
      'Выберите основание и высоту для вычисления объёма или разложите поверхность на грани. Исследуйте отношение объёмов двух тел.',
      'Сравните пирамиды с общим основанием. Проверьте, как отношение их объёмов связано с расстояниями вершин до плоскости основания.',
      'При изменении всех линейных размеров в одно и то же число раз сравните коэффициенты изменения площадей и объёмов.',
    ],
    en: [
      'Volume and surface area problems',
      'Choose a base and height for a volume calculation or break a surface into faces. Investigate the ratio of two volumes.',
      'Compare pyramids sharing a base. Relate their volume ratio to the distances of their apexes from the base plane.',
      'Scale every length by the same factor. Compare the scale factors for areas and volumes.',
    ],
  },
  {
    slug: 'parallelism',
    matches: (t) => t.topic === 'parallelism' || t.kind.includes('parallel'),
    ru: [
      'Доказательство параллельности в пространстве',
      'Как доказать параллельность прямой и плоскости или двух плоскостей? Найдите на чертеже прямые, которые позволяют применить признаки параллельности.',
      'Для прямой вне плоскости найдите в этой плоскости параллельную ей прямую. Объясните отдельно, почему исходная прямая не лежит в плоскости.',
      'Для двух различных плоскостей найдите в каждой пару пересекающихся прямых. Установите параллельность соответствующих прямых из разных пар.',
    ],
    en: [
      'Proving parallelism in space',
      'Prove that a line is parallel to a plane or that two planes are parallel. Use pairs of lines in the drawing to justify the conclusion.',
      'Find a line in the plane parallel to the given line. Explain separately why the given line does not lie in the plane.',
      'For two distinct planes, find two intersecting lines in each and prove that corresponding lines are parallel.',
    ],
  },
];

export function guides(locale: AppLocale): Topic[] {
  return lessons.map((lesson) => {
    const [name, description, ...steps] = lesson[locale];
    return { slug: lesson.slug, name, description, steps };
  });
}

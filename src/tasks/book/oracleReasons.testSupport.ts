/**
 * The independent mathematical reason behind each platform-school task's `expected` value, keyed by task
 * id: how the answer follows from the statement by elementary identities, never by running a solver.
 * A fixture for the corpus checks; it is not displayed and does not ship with the application.
 */
export const ORACLE_REASONS: Readonly<Record<string, string>> = {
  'school-box-diagonal-edge': 'AC=5, AC1=13; AB/AC1=3/13 in the right triangle ABC1.',
  'school-box-diagonal-base': 'AC=5 and CC1=12, so AC1=13 and sin(phi)=12/13.',
  'school-box-oblique-plane': 'BC and BC1 are perpendicular to AB; BC/BC1=4/sqrt(160).',
  'school-box-vertex-base-line': 'BC is perpendicular to the plane of the face ABB1A1, so A1B is perpendicular to BC; A1B²=3²+12².',
  'school-box-altitude-space-triangle': 'Triangle ABC1 is right at B; its altitude is AB*BC1/AC1=3*sqrt(160)/13.',
  'school-box-distance-diagonal-plane': 'V(BADC1)=24; S(ADC1)=2*sqrt(153); 3V/S=12/sqrt(17).',
  'school-box-distance-intercepts': 'V(ABDA1)=24; Heron gives S(BDA1)=6*sqrt(26); d=3V/S.',
  'school-box-oblique-triangle-area': 'AB perpendicular BC1, area=3*sqrt(4²+12²)/2.',
  'school-box-corner-tetrahedron': 'S(ABD)=3*4/2=6; height is12; V=6*12/3.',
  'school-box-diagonal-section': 'The section is a rectangle with sides sqrt(3²+4²)=5 and12.',
  'school-box-triangular-section': 'Section sides are5,sqrt(153),sqrt(160); Heron area²=936.',
  'school-box-midpoint-inclination': 'BM=6; AM=sqrt(3²+6²); sine=6/sqrt(45).',
  'school-prism3-skew-diagonals-angle': 'After parallel translation, the cosine rule gives (8²-6²/2)/(6²+8²).',
  'school-prism3-diagonal-base-edge': 'The projection onto AB has length6 and base angle is120°; acute cosine=6/(2*10).',
  'school-prism3-face-diagonal-inclination': 'The side face is a6-by8 rectangle, diagonal10; sine=8/10.',
  'school-prism3-upper-point-base-edge': 'A1B=A1C=10, so the median A1H of the isosceles triangle A1BC is its altitude; A1H²=100-9=91.',
  'school-prism3-point-face-diagonal': 'Triangle ABC1 has sides6,10,10; area3sqrt(91), altitude to side10 is3sqrt(91)/5.',
  'school-prism3-oblique-plane-distance': 'Tetrahedron A1ABC1 has volume24sqrt(3); S(ABC1)=3sqrt(91).',
  'school-prism3-distance-side-face': 'Altitude from C to AB in the equilateral base is also perpendicular to the vertical face.',
  'school-prism3-tetrahedron-third': 'Base area9sqrt(3), height8; one third of prism volume.',
  'school-prism3-triangle-two-top-vertices': 'Sides10,10,6 give altitude sqrt(100-9) and area3sqrt(91).',
  'school-prism3-quarter-edge': 'CM=2, AC=6; sine=2/sqrt(40).',
  'school-prism6-three-perpendiculars': 'AC is perpendicular to AF in a regular hexagon; AF is also perpendicular to CC1.',
  'school-prism6-triangle-altitude': 'AC=4sqrt(3), AF1=5 and AC perpendicular AF1; altitude=20sqrt(3)/sqrt(73).',
  'school-prism6-alternate-vertices-area': 'AC=4sqrt(3); AE1=CE1=sqrt(57); altitude to AC=sqrt(45).',
  'school-prism6-alternate-base-volume': 'ACE is equilateral with side4sqrt(3), area12sqrt(3); height3.',
  'school-prism6-long-diagonal-section': 'AD=8, height3; the section is an8-by3 rectangle.',
  'school-prism6-short-diagonal-section': 'AC=4sqrt(3), height3; the vertical section is rectangular.',
  'school-prism6-ratio-diagonal': 'AD=8, DM=1; sine=1/sqrt(65).',
  'school-pyramid4-edge-base': 'Circumradius of base=3sqrt(2), height4; lateral edge=sqrt(34), sine4/sqrt(34).',
  'school-pyramid4-base-dihedral': 'Base inradius3 and height4 give apothem5; cosine of the linear angle=3/5.',
  'school-pyramid4-opposite-lateral-lines': 'SA²=SC²=34, AC²=72; cosine of ASC=-1/17, acute line angle uses1/17.',
  'school-pyramid4-centre-face-distance': 'Right triangle SOM has legs4 and3, hypotenuse5; distance to SM=12/5.',
  'school-pyramid4-far-vertex-face-distance': 'V(CSAB)=24; S(SAB)=15; d=3*24/15.',
  'school-pyramid4-apothem-distance': 'The apothem is sqrt(4²+3²)=5.',
  'school-pyramid4-diagonal-triangle': 'AC=6sqrt(2); height from S to AC=4; area=12sqrt(2).',
  'school-pyramid4-half-base-tetrahedron': 'S(ABC)=18; height4; V=18*4/3.',
  'school-pyramid4-parallel-midsection': 'The section is a square similar to the base with ratio1/2; area36/4.',
  'school-pyramid4-trapezoid-section': 'Section ABMN is a trapezoid with bases6,3 and altitude sqrt((9/2)²+2²)=sqrt(97)/2.',
  'school-pyramid4-edge-height-ratio': 'SM/SB=1/3, so the remaining height is(2/3)*4.',
  'school-pyramid4-unequal-edge-ratios': 'V(SABC)=24; successive common-altitude ratios give24*(1/2)*(1/3)*(2/3)=8/3.',
  'school-pyramid3-base-dihedral': 'Base inradius=sqrt(3), apothem=sqrt(39); cosine=1/sqrt(13).',
  'school-pyramid3-vertex-face-distance': 'V(SABC)=18sqrt(3), S(SBC)=3sqrt(39); d=3V/S=18/sqrt(13).',
  'school-pyramid3-skew-opposite-edges':
    'AB is perpendicular to median plane CSM. MC=3sqrt(3), altitude6, CS=4sqrt(3); distance=2S(MCS)/CS=9/2.',
  'school-pyramid6-axial-triangle': 'AD=8, height3; area=8*3/2.',
  'school-pyramid6-centre-side-face': 'Inradius=2sqrt(3), height3, apothem=sqrt(21); right-triangle altitude=6/sqrt(7).',
  'school-pyramid6-parallel-section': 'Base area24sqrt(3), section similarity ratio1/2, so area6sqrt(3).',
  'school-tetrahedron-opposite-edge-angle':
    'The line joining midpoints of AC and BC is parallel AB; the isosceles-face symmetry yields perpendicular opposite edges.',
  'school-tetrahedron-face-median': 'A median of an equilateral face bisects its60-degree angle.',
  'school-tetrahedron-height': 'Base circumradius=2sqrt(3); height²=6²-12=24.',
  'school-tetrahedron-half-edge-height': 'The midpoint height is half of the full altitude2sqrt(6).',
  'school-tetrahedron-skew-distance': 'Their midpoint connector is the common perpendicular; length²=(3sqrt(3))²-3²=18.',
  'school-tetrahedron-midpoint-face-area': 'Every side is3 by the midsegment theorem; equilateral area9sqrt(3)/4.',
  'school-tetrahedron-similar-volume': 'Original volume=18sqrt(2); similarity ratio1/2 gives volume ratio1/8.',
  'school-tetrahedron-midpoint-square-section':
    'The fourth midpoint lies on BD; all sides3, adjacent sides parallel to perpendicular opposite edges, so the section is a square.',
  'school-tetrahedron-median-plane-area': 'AM=DM=3sqrt(3), AD=6; altitude to AD=sqrt(27-9)=3sqrt(2).',
  'school-octahedron-obtuse-dihedral': 'With M midpoint AB, MS=MS1=2sqrt(3) and SS1=4sqrt(2); cosine rule gives(12+12-32)/24=-1/3.',
  'school-octahedron-equatorial-section': 'The equatorial section is the square ABCD of side4.',
  'school-octahedron-quarter-volume': 'S(ABC)=8, pyramid height=2sqrt(2), volume16sqrt(2)/3.',
  'school-octahedron-axial-triangle': 'SA=AS1=4, SS1=4sqrt(2), so the triangle is right at A and area8.',
  'school-octahedron-surface-area': 'Eight equilateral faces of edge4; S=8*(sqrt(3)/4)*16=32sqrt(3).',
  'school-trapezoid-prism-volume':
    'The leg projects onto (8-2)/2=3; the trapezoid height is sqrt(5²-3²)=4. Its area is (8+2)·4/2=20, and the right prism volume is 20·6=120.',
  'school-prism8-volume': 'A regular octagon of side a has area 2(1+sqrt(2))a²; multiply by height 3.',
  'school-prism8-surface': 'Two octagonal bases have area 16(1+sqrt(2)); eight lateral rectangles have total area 48.',
  'school-prism12-volume': 'A regular dodecagon of side a has area 3(2+sqrt(3))a²; multiply by height 3.',
  'school-prism12-surface': 'Twice the dodecagon area 24+12sqrt(3), plus perimeter 24 times height 3.',
  'school-pyramid8-volume': 'The octagonal base area is 8(1+sqrt(2)); height 3 cancels the factor one third.',
  'school-pyramid12-volume': 'The dodecagonal base area is 24+12sqrt(3); height 3 cancels the factor one third.',
  'school-pyramid12-axial-section': 'AG is a diameter of length 2(sqrt(6)+sqrt(2)); the section altitude is 3.',
  'school-general-triangular-pyramid-volume': 'The right triangular base has area 3·4/2=6; volume is 6·6/3=12 regardless of the apex foot.',
  'school-octahedron-volume': 'Two square pyramids of base area 9 and height 3/sqrt(2) give 9sqrt(2).',
  'school-cylinder-surface': '2πr²+2πrh = 18π+24π.',
  'school-cone-volume': 'πr²h/3 = π·9·4/3.',
  'school-frustum-cone-volume': 'Completing the cone: heights 20/3 and 8/3 over the radii 5 and 2 give (π·25·(20/3) − π·4·(8/3))/3 = 52π.',
  'school-frustum-cone-surface': 'The generator is sqrt(4²+(5−2)²)=5; the lateral area is π(5+2)·5=35π, the bases give 25π+4π.',
  'school-frustum-pyramid-volume': 'The base areas are 16 and 4; the pyramids on them have heights 6 and 3, so (16·6 − 4·3)/3 = 28.',
  'school-sphere-surface': '4πr² = 36π.',
  'school-cylinder-axial-section': 'An axial rectangle has sides 2r=6 and h=4.',
  'school-cone-axial-section': 'The axial triangle has base 2r=6 and altitude h=4.',
  'school-cone-half-height-section': 'Similarity halves the radius, so the circular area is π·2².',
  'school-sphere-great-section': 'A plane through the centre cuts a disk of the sphere radius 3.',
  'school-sphere-latitude-section': 'The centre is at distance r sin30°=2 from the plane; squared section radius is 16−4=12.',
  'supplement1-pyramid-abk':
    'Since AB is parallel to DC, the plane through A, B, K meets face SDC in a line through K parallel to DC; it crosses SD at L with SL:LD=SK:KC=1:2, so KL=DC/3=2. In coordinates with the base centred at the origin (A=(-3,-3,0), B=(3,-3,0), S=(0,0,6)), K=(1,1,4) and L=(-1,1,4): the perpendicular distance between lines AB and KL within the trapezoid is 4√2, giving S=(6+2)/2·4√2=16√2.',
  'supplement1-box-a1d1k':
    'The plane A1D1K meets BB1 at its own midpoint M, giving rectangle A1D1KM: A1D1=AD=3 is perpendicular to A1M=√(AB²+(AA1/2)²)=√(4²+3²)=5, so S=3·5=15.',
  'supplement1-prism-kb1c1':
    'In the base, the line through K parallel to BC meets AC at N with AN:NC=AK:KB=2:3, so KN=2; B1C1=BC=5 is parallel to KN. Using coordinates, the distance between lines KN and B1C1 is 3√19/2, so the trapezoid KNC1B1 has area (1/2)(2+5)(3√19/2)=21√19/4.',
  'supplement1-cube-klm':
    'With A at the origin and edge 6, K=(0,4,6), L=(4,6,6), M=(3,6,0). The cutting plane also meets AD at N=(0,4.5,0), giving planar quadrilateral KLMN. Triangulated along diagonal KM: triangle KLM has area √181 and triangle KMN has area 3√181/4, for a total of 7√181/4.',
  'supplement1-cube-hexagon':
    'With A at the origin and edge 6, K=(2,0,0), L=(0,0,2), M=(3,6,6) give the plane 6x−7y+6z=12. It meets six edges — AB at K, BC at (6,24/7,0), CC1 at (6,6,3), C1D1 at M, D1A1 at (0,24/7,6), AA1 at L — and the shoelace sum over this hexagon gives area 649/14.',
  'supplement1-prism-klm':
    'With A at the origin, K=(2,0,0) and L=(4,2√3,0) lie in the base, and M=(1.5,1.5√3,8) is the midpoint of A1C1. The plane through K, L, M satisfies the equation of the whole edge A1C1 (both A1 and C1 lie on it), so the section is quadrilateral A1KLC1. Triangulated along diagonal A1L: area(A1KL)=2√67, area(A1LC1)=3√67, total 5√67.',
  'supplement1-cube-abc1d1':
    'AB is parallel to C1D1 (opposite sides of the square base and top), so the plane through A, B, C1 contains all of C1D1 too: the section ABC1D1 is a rectangle with AB=4 and BC1=√(BC²+CC1²)=4√2, area 16√2.',
  'supplement1-box-adc1b1':
    'AD is parallel to B1C1 (both equal BC), so the plane through A, D, C1 also contains B1: the section ADC1B1 is a rectangle with AD=3 and DC1=√(DC²+CC1²)=√(4²+6²)=2√13, area 6√13.',
  'supplement1-hexprism-a1b1d':
    'A1B1 is parallel to ED (opposite sides of the regular hexagon), so the plane through A1, B1, D also contains E, and it crosses the lateral edges CC1 and FF1 at their midpoints height-wise. With A at the origin, the shoelace sum over the six section vertices D, E, the point on FF1, A1, B1, and the point on CC1 gives area 3√21.',
  'supplement1-parallelepiped-tetrahedron-volume':
    'Base area 4·3·sin60° = 6√3 and height 5 give the parallelepiped volume 30√3; cutting off the four corner tetrahedra at B, D, A1 and C1 (each one sixth of it) leaves ACB1D1 with one third of it, 10√3. Confirmed by the scalar triple product of AC, AB1, AD1 divided by 6.',
  'supplement1-tetrahedron-face-centres-volume':
    'The centroids of the four faces are the image of the vertices under the homothety centred at the centroid of ABCD with ratio -1/3, so the volume is (1/3)^3 of the original. V(ABCD) = (1/3)·(6·4/2)·9 = 36, hence 36/27 = 4/3; confirmed by the triple product of the four centroids with coordinates A=(0,0,0), B=(6,0,0), C=(0,4,0), D=(0,0,9).',
  'supplement1-prism-face-centres-triangle':
    'With v the lateral shift vector, K=(A+B+v)/2, L=(B+C+v)/2 and M=(A+C+v)/2, so KLM is the medial triangle of ABC translated by v/2 and its area is S(ABC)/4. S(ABC) = (1/2)·6·4·sin60° = 6√3, hence 3√3/2; confirmed by the cross product of KL and KM in coordinates.',
  'supplement1-parallelogram-pyramid-abk':
    'AB is parallel to DC, so the plane ABK meets face SDC in the line through K parallel to DC, crossing SD at L with SL:LD = 1:2 and KL = DC/3 = 2; the section is the trapezoid ABKL with bases 6 and 2. With A=(0,0,0), B=(6,0,0), D=(2,2√3,0), C=(8,2√3,0), S=(4,√3,6) the distance between AB and KL is 8√3/3, so S = (6+2)/2·8√3/3 = 32√3/3.',
  'supplement1-pentagonal-pyramid-sac':
    'The plane through S, A and C meets the base plane in the line AC, whose chord inside the pentagon is the diagonal AC itself, so the section is triangle SAC. With AC=(6,3,0) and AS=(2,3,6) the cross product is (18,-36,12), of length 42, so the area is 42/2 = 21.',
  'supplement1-parallelepiped-a1d1-midpoint':
    'A1D1 is parallel to BC, so the plane meets face BCC1B1 in the line through K parallel to BC, cutting BB1 at its midpoint M; the section A1D1KM is a parallelogram. With A at the origin and A1=(0,0,4), the sides of the parallelogram are A1D1=(3/2, 3√3/2, 0) and A1M=(4, 0, -2), whose cross product has length 12, so S = 12.',
  'supplement1-prism-kb1c1-oblique-base':
    'B1C1 is parallel to BC, so the plane meets the base in the line through K parallel to BC, reaching AC at N with AN:NC = 2:3 and KN = 2·BC/5. Here BC = √(25+100-50) = 5√3, so KN = 2√3 and B1C1 = 5√3; the section is the trapezoid KNC1B1. The lateral edges are perpendicular to the base (A1 is above A), and in coordinates the distance between the parallel sides is 5, so S = (2√3+5√3)/2·5 = 35√3/2.',
  'supplement1-tetrahedron-mnk':
    'With A=(0,0,0), B=(6,0,0), C=(0,4,0), D=(0,0,9): M=(3,0,0), N=(4,4/3,0), K=(0,2,4.5). The plane through them meets AD at L=(0,0,3), so AL:LD = 1:2, and the section is the quadrilateral MNKL. Its diagonals MK=(-3,2,4.5) and NL=(-4,-4/3,3) have cross product of length √369, so S = √369/2 = 3√41/2.',
  'supplement1-tetrahedron-mn':
    'With A=(0,0,0), B=(6,0,0), C=(3,3√3,0), D=(3,√3,2√6) the midpoints are M=(3,0,0) and N=(3,2√3,√6), so MN²=12+6=18. Equivalently MN is the median of the isosceles triangle CMD with CM=DM=3√3 and CD=6: MN²=27−9=18.',
  'supplement1-pyramid-sa-bc':
    'With the base centred at the origin: A=(2√3,0,0), B=(−√3,3,0), C=(−√3,−3,0), S=(0,0,6), so M=(√3,0,3) and N=(−√3,0,0); MN²=(2√3)²+3²=21.',
  'supplement1-cube-km': 'With A at the origin and edge 6: K=(2,0,0), M=(3,6,6), so KM²=1+36+36=73.',
  'supplement1-tetrahedron-midline':
    'KL joins the midpoints of AB and AC in triangle ABC, so KL is parallel to BC and KL=BC/2; confirmed with A=(0,0,0), B=(6,0,0), C=(3,3√3,0), where KL has length 3 and BC has length 6.',
  'supplement1-tetrahedron-centroids':
    'With E the midpoint of CD, K lies on the median EB and L on the median EA with EK:EB=EL:EA=1:3, so KL is parallel to AB and KL=AB/3; confirmed with the centroids of BCD and ACD computed from A=(0,0,0), B=(6,0,0), C=(3,3√3,0), D=(3,√3,2√6): KL=2, AB=6.',
  'supplement1-cube-diagonals-ratio':
    'A space diagonal of a cube with edge a has length a√3 and a face diagonal has length a√2, so the ratio is √3/√2=√6/2, independent of a.',
  'supplement1-cube-ab-cc1':
    'With A at the origin, AB=(4,0,0) and CC1=(0,0,4) are not parallel, and with AC=(4,4,0) the mixed product (AC,AB,CC1)=−64 is nonzero, so the lines are not coplanar: they are skew.',
  'supplement1-cube-a1b-d1c':
    'A1B=(4,0,−4) and D1C=(4,0,−4) are equal vectors, and D1 does not lie on line A1B (A1D1=(0,4,0) is not a multiple of it), so the lines are parallel and distinct.',
  'supplement1-cube-diagonals-meet':
    'Both diagonals pass through the centre (2,2,2) of the cube: A=(0,0,0), C1=(4,4,4) and B=(4,0,0), D1=(0,4,4) have the same midpoint, so they meet at K, the midpoint of AC1, and AK=AC1/2.',
  'supplement1-pyramid-mn-cd':
    'With the base centred at the origin and S=(0,0,6): M=(−1.5,−1.5,3), N=(1.5,−1.5,3), so MN=(3,0,0), and CD=(−6,0,0) is a multiple of it; M is not on line CD (z=3 versus z=0), so the lines are parallel and distinct.',
  'supplement1-tetrahedron-an-dm':
    'AN lies in plane ABD and DM in plane BCD; these planes meet in line BD, where AN has only the point N and DM only the point D. N≠D, so the lines have no common point; they are not parallel (AN is not a multiple of DM), hence skew. Confirmed by a nonzero mixed product with A=(0,0,0), B=(6,0,0), C=(3,3√3,0), D=(3,√3,2√6).',
  'supplement1-prism-ab1-a1b':
    'ABB1A1 is a rectangle (A=(0,0,0), B=(6,0,0), A1=(0,0,6), B1=(6,0,6)): AB1 and A1B are its diagonals, they are not parallel and meet at the centre K=(3,0,3), the midpoint of AB1.',
  'supplement1-cube-plane-c1m-bd1':
    'With A at the origin: B=(4,0,0), C=(4,4,0), C1=(4,4,4), D1=(0,4,4), M=(2,4,0). The normal of the plane is C1M×BD1=(-2,0,-4)×(-4,4,4)=(16,24,-8), proportional to (2,3,-1), so the plane is 2x+3y-z=16. The edge BC is (4,4s,0): 8+12s=16 gives s=2/3, so BK=2/3 of BC and BK:KC=2:1.',
  'supplement1-pyramid-plane-bn-ac':
    'With the base centred at the origin: A=(-3,-3,0), B=(3,-3,0), C=(3,3,0), S=(0,0,6), N=S+2/3(C-S)=(2,2,2). The normal is BN×AC=(-1,5,2)×(6,6,0)=(-12,12,-36), proportional to (1,-1,3), so the plane is x-y+3z=6. The edge SA is (-3s,-3s,6-6s): 18-18s=6 gives s=2/3, so SK:KA=2:1.',
  'supplement1-tetrahedron-plane-l-ac-bk':
    'Ratios along a line are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0), D=(0,0,1): K=(0,0,3/4), L=(0,1/2,1/2). The normal is AC×BK=(0,1,0)×(-1,0,3/4)=(3/4,0,1), so the plane through L is 3x/4+z=1/2. The edge BC is (1-s,s,0): 3(1-s)/4=1/2 gives s=1/3, so the point divides BC as 1:2 from B.',
  'supplement1-box-plane-cm-b1d':
    'With A at the origin: B=(3,0,0), C=(3,4,0), D=(0,4,0), B1=(3,0,6), M=(0,16/5,0). The normal is CM×B1D=(-3,-4/5,0)×(-3,4,-6)=(24/5,-18,-72/5), proportional to (4,-15,-12), so the plane through C is 4x-15y-12z=-48. The edge BB1 is (3,0,6s): 12-72s=-48 gives s=5/6, so BK=(5/6)·6=5.',
  'supplement1-box-plane-a1dc1':
    'With A at the origin: A1=(0,0,5), D=(0,3,0), C1=(4,3,5), B=(4,0,0), D1=(0,3,5). The normal is A1D×A1C1=(0,3,-5)×(4,3,0)=(15,-20,-12), so the plane is 15x-20y-12z=-60. The diagonal BD1 is (4-4s,3s,5s): 60-180s=-60 gives s=2/3, so BK:KD1=2:1.',
  'supplement1-box-plane-ab1c':
    'With A at the origin: B=(4,0,0), C=(4,3,0), B1=(4,0,6), M=(0,3,3). The normal is AB1×AC=(4,0,6)×(4,3,0)=(-18,24,12), so the plane is -3x+4y+2z=0. The segment BM is (4-4s,3s,3s): -12+12s+12s+6s=0 gives s=2/5, so BK:KM=2:3.',
  'supplement1-cube-plane-d1-parallel-cek':
    'With A at the origin: C=(4,4,0), E=(2,0,0), K=(0,4,2), D1=(0,4,4). The normal of the plane CEK is CE×CK=(-2,-4,0)×(-4,0,2)=(-8,4,-16), proportional to (-2,1,-4); the parallel plane through D1 is -2x+y-4z=-12. The diagonal DB1 is (4s,4-4s,4s): 4-28s=-12 gives s=4/7, so the ratio is 4:3 from D.',
  'supplement1-box-plane-nbm':
    'With A at the origin: M=(0,3/2,0), N=(4,3,5/2), B=(4,0,0), A1=(0,0,5), C=(4,3,0). The normal is BM×BN=(-4,3/2,0)×(0,3,5/2)=(15/4,10,-12), so the plane is 15x/4+10y-12z=15. The diagonal A1C is (4s,3s,5-5s): 105s-60=15 gives s=5/7, so A1K:KC=5:2.',
  'supplement1-prism-plane-a1-parallel-bcm':
    'Ratios along a line are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0), A1=(0,0,6), C1=(0,1,6), M=(0,0,3). The normal of BCM is BC×BM=(-1,1,0)×(-1,0,3)=(3,3,1); the parallel plane through A1 is 3x+3y+z=6. The diagonal AC1 is (0,s,6s): 9s=6 gives s=2/3, so AK:KC1=2:1.',
  'supplement1-cube-plane-c1-parallel-blk':
    'With A at the origin: B=(5,0,0), K=(0,3,0), L=(5,5,10/3), C=(5,5,0), C1=(5,5,5), M=(0,0,5/2). The normal of BLK is BL×BK=(0,5,10/3)×(-5,3,0)=(-10,-50/3,25), proportional to (-6,-10,15); the parallel plane through C1 is -6x-10y+15z=-5. The segment CM is (5-5s,5-5s,5s/2): -30+30s-50+50s+37.5s=-5, i.e. 117.5s=75, gives s=30/47, so the ratio is 30:17 from C.',
  'supplement1-tetrahedron-plane-dm-parallel-an':
    'Ratios along a line are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0), D=(0,0,1): N=(1/2,0,1/2), M=(1/2,1/2,0). The normal is DM×AN=(1/2,1/2,-1)×(1/2,0,1/2)=(1/4,-3/4,-1/4), proportional to (1,-3,-1); the plane through D is x-3y-z=-1. The edge AC is (0,s,0): -3s=-1 gives s=1/3, so AK:KC=1:2.',
  'supplement1-prism-plane-bm-parallel-nk':
    'Ratios along a line are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0) with height 8: M=(0,0,4), N=(1/2,1/2,0), K=(1,0,2). The normal is BM×NK=(-1,0,4)×(1/2,-1/2,2)=(2,4,1/2), proportional to (4,8,1); the plane through B is 4x+8y+z=4. The edge AC is (0,s,0): 8s=4 gives s=1/2, so AL:LC=1:1.',
  'supplement1-prism-plane-nk-parallel-bm':
    'Ratios along a line are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0) with height 8: M=(0,0,4), N=(1/2,1/2,0), K=(1,0,2). The normal is NK×BM=(1/2,-1/2,2)×(-1,0,4)=(-2,-4,-1/2), proportional to (4,8,1); the plane through N is 4x+8y+z=6. The edge AC is (0,s,0): 8s=6 gives s=3/4, so AL:LC=3:1.',
  'supplement1-tetrahedron-pq-parallel-cm':
    'Ratios along a line and of parallel segments are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0), D=(0,0,1): K=(1/2,0,1/2), L=(0,1/2,1/2), M=(1/2,0,0). The plane through B and L parallel to CM=(1/2,-1,0) has normal BL×CM=(1/2,1/4,3/4), so it is 2x+y+3z=2; the median AK=(s/2,0,s/2) meets it at s=4/5, P=(2/5,0,2/5). The parallel through P meets BL=(1-m,m/2,m/2) at m=4/5 (from z), and P+λCM with y=-λ gives λ=-2/5, so PQ=(2/5)CM.',
  'supplement1-tetrahedron-pq-parallel-ck':
    'Ratios of parallel segments are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0), D=(0,0,1): M=(0,0,1/2), N=(1/2,0,1/2), K=(1/4,0,0). The plane CNK has normal CN×CK=(1/2,-1,1/2)×(1/4,-1,0)=(1/2,1/8,-1/4), so it is 4x+y-2z=1; the median BM=(1-s,0,s/2) meets it at s=3/5, P=(2/5,0,3/10). The line through P parallel to CK meets CN=(m/2,1-m,m/2) at m=3/5 (from z), and the y-coordinates give P+λCK with λ=-2/5, so PQ=(2/5)CK.',
  'supplement1-tetrahedron-heights-meet':
    'Ratios along a line are affine invariants, so take A=(0,0,0), B=(1,0,0), C=(0,1,0), D=(0,0,1): E=(1/3,1/3,1/3), F=(0,1/3,1/3). Then AE=(s/3,s/3,s/3) and BF=(1-t,t/3,t/3) meet when s=t and s/3=1-s, so s=3/4 and AG=(3/4)AE, that is AG:GE=3:1.',
  'supplement1-pyramid-kl-parallel-sc':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of CA with C-to-A ratio 1:2, the point of BC with B-to-C ratio 1:1, L, K (4 corners). The area squared is 5341/48, so S = 7/12·√327.',
  'supplement1-cube-kl-parallel-bd1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of A1B1 with A1-to-B1 ratio 1:2, K, the point of CC1 with C-to-C1 ratio 3:1, L (4 corners). The area squared is 1053/2, so S = 9/2·√26.',
  'supplement1-pyramid-mn-parallel-sa':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of CA with C-to-A ratio 1:1, N, M (3 corners). The area squared is 351/16, so S = 3/4·√39.',
  'supplement1-cube-parallel-bc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of AB with A-to-B ratio 1:1, C, M, A1 (4 corners). The area squared is 384, so S = 8·√6.',
  'supplement1-cube-nm-parallel-ab1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of AA1 with A-to-A1 ratio 1:1, M, N (3 corners). The area squared is 153/4, so S = 3/2·√17.',
  'supplement1-pyramid-mc-parallel-bd':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of SA with S-to-A ratio 1:2, M, C, the point of SD with S-to-D ratio 1:1 (4 corners). The area squared is 216, so S = 6·√6.',
  'supplement1-pyramid-parallel-ak-bk':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: M, the point of SB with S-to-B ratio 1:2, the point of SC with S-to-C ratio 1:5 (3 corners). The area squared is 7/3, so S = 1/3·√21.',
  'supplement1-prism-parallel-a1n-mb':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: A, the point of BC with B-to-C ratio 1:1, N (3 corners). The area squared is 243/2, so S = 9/2·√6.',
  'supplement1-cube-mc1-parallel-bd1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: M, the point of BC with B-to-C ratio 2:1, C1 (3 corners). The area squared is 224/9, so S = 4/3·√14.',
  'supplement1-pyramid-parallel-sab':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of CA with C-to-A ratio 2:1, the point of BC with B-to-C ratio 1:2, K (3 corners). The area squared is 208/3, so S = 4/3·√39.',
  'supplement1-prism-parallel-bcc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: K, the point of CA with C-to-A ratio 1:1, the point of C1A1 with C1-to-A1 ratio 1:1, the point of A1B1 with A1-to-B1 ratio 1:1 (4 corners). The area squared is 576, so S = 24·.',
  'supplement1-cube-parallel-aa1c1c':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of AB with A-to-B ratio 1:1, the point of BC with B-to-C ratio 1:1, the point of B1C1 with B1-to-C1 ratio 1:1, the point of A1B1 with A1-to-B1 ratio 1:1 (4 corners). The area squared is 128, so S = 8·√2.',
  'supplement1-cube-parallel-d1cek':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of AA1 with A-to-A1 ratio 3:1, the point of BB1 with B-to-B1 ratio 1:3, the point of CC1 with C-to-C1 ratio 1:1, D1 (4 corners). The area squared is 336, so S = 4·√21.',
  'supplement1-cube-parallel-a1bc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: K, the point of AB with A-to-B ratio 1:2, the point of BC with B-to-C ratio 2:1, the point of CC1 with C-to-C1 ratio 1:2, the point of C1D1 with C1-to-D1 ratio 2:1, the point of D1A1 with D1-to-A1 ratio 1:2 (6 corners). The area squared is 2028, so S = 26·√3.',
  'supplement1-tetrahedron-parallel-ac-bk':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of AD with A-to-D ratio 1:1, the point of AB with A-to-B ratio 2:1, the point of BC with B-to-C ratio 1:2, L (4 corners). The area squared is 1275/16, so S = 5/4·√51.',
  'supplement1-cube-kind-a1bc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: B, C1, A1 (3 corners). Exact side vectors, squared lengths and dot products classify it as: equilateral triangle.',
  'supplement1-cube-kind-abc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: A, B, C1, D1 (4 corners). Exact side vectors, squared lengths and dot products classify it as: rectangle.',
  'supplement1-cube-kind-klm':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: K, L, M, the point of C1D1 with C1-to-D1 ratio 1:1, the point of D1A1 with D1-to-A1 ratio 1:1, the point of AA1 with A-to-A1 ratio 1:1 (6 corners). Exact side vectors, squared lengths and dot products classify it as: regular hexagon.',
  'supplement1-cube-kind-bdm':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: B, M, D (3 corners). Exact side vectors, squared lengths and dot products classify it as: isosceles triangle.',
  'supplement1-cube-kind-klc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: K, the point of BB1 with B-to-B1 ratio 1:2, C1, the point of DD1 with D-to-D1 ratio 1:2, L (5 corners). Exact side vectors, squared lengths and dot products classify it as: pentagon.',
  'supplement1-pyramid-kind-abk':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: A, B, K, the point of SD with S-to-D ratio 1:2 (4 corners). Exact side vectors, squared lengths and dot products classify it as: isosceles trapezoid.',
  'supplement1-box-kind-a1d1k':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: A1, the point of BB1 with B-to-B1 ratio 1:1, K, D1 (4 corners). Exact side vectors, squared lengths and dot products classify it as: rectangle.',
  'supplement1-pyramid-kind-kl-parallel-sc':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of CA with C-to-A ratio 1:2, the point of BC with B-to-C ratio 1:1, L, K (4 corners). Exact side vectors, squared lengths and dot products classify it as: trapezoid.',
  'supplement1-cube-kind-kl-parallel-bd1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of A1B1 with A1-to-B1 ratio 1:2, K, the point of CC1 with C-to-C1 ratio 3:1, L (4 corners). Exact side vectors, squared lengths and dot products classify it as: trapezoid.',
  'supplement1-pyramid-kind-parallel-sab':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of CA with C-to-A ratio 2:1, the point of BC with B-to-C ratio 1:2, K (3 corners). Exact side vectors, squared lengths and dot products classify it as: isosceles triangle.',
  'supplement1-prism-kind-parallel-bcc1':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: K, the point of CA with C-to-A ratio 1:1, the point of C1A1 with C1-to-A1 ratio 1:1, the point of A1B1 with A1-to-B1 ratio 1:1 (4 corners). Exact side vectors, squared lengths and dot products classify it as: rectangle.',
  'supplement1-cube-kind-parallel-d1cek':
    'Exact rational check in an affine frame of the solid with its Gram matrix: the section polygon has the corners: the point of AA1 with A-to-A1 ratio 3:1, the point of BB1 with B-to-B1 ratio 1:3, the point of CC1 with C-to-C1 ratio 1:1, D1 (4 corners). Exact side vectors, squared lengths and dot products classify it as: parallelogram.',
  'supplement1-box-proof-aa1-dd1c1':
    'With A at the origin and edges along the axes, D=(0,3,0), D1=(0,3,5), C1=(4,3,5) span the plane y=3; the direction of AA1 is (0,0,5), so the mixed product of AA1 with DD1 and DC1 vanishes, and A has y=0, so it is not in the plane. Hence AA1 is parallel to the plane DD1C1.',
  'supplement1-prism-proof-a1l-abc':
    'L=B1+(C1-B1)/3 lies at the height of the top base, as does A1, so A1L is a horizontal vector and the mixed product with AB and AC vanishes (A1L is parallel to the base plane); A1 is at height h, not in the plane ABC.',
  'supplement1-tetrahedron-proof-mn-acd':
    'Take A as the origin and AB, AC, AD as the frame. K=C+(D-C)/3, M=B/2, N=(B+K)/2, so MN=N-M=K/2=(AK)/2, a vector of the plane ACD (K lies on CD). M has a nonzero B-coordinate, so M is not in the plane ACD, and MN is parallel to it.',
  'supplement1-cube-proof-planes-add1-bcc1':
    'With A at the origin the planes are x=0 and x=a: the direction vectors of both are AD and AA1, and B is not in the plane x=0, so the planes are parallel and distinct.',
  'supplement1-cube-proof-planes-ab1d1-c1bd':
    'Both planes have the directions (1,0,1) and (0,1,1) up to scale (AB1 and AD1 in the first, DC1 and BC1 in the second, as C1-D=(a,0,a) and C1-B=(0,a,a)), and C1 is not in the plane x+y-z=0 of the first, so the planes are parallel and distinct.',
  'supplement1-tetrahedron-proof-skew-an-dm':
    'In the frame B=(1,0,0), C=(0,1,0), D=(0,0,1) with A at the origin, N=(1/2,0,1/2), M=(1/2,1/2,0); the directions AN and DM=(1/2,1/2,-1) are not proportional and the mixed product (AD, AN, DM) is nonzero, so the lines are neither parallel nor coplanar.',
  'supplement1-pyramid-proof-mn-cd':
    'M and N are the midpoints of SA and SB, so MN=AB/2 and AB is parallel to CD (opposite sides of the square base, CD=-AB); the lines are distinct because C does not lie on MN.',
  'supplement1-tetrahedron-proof-face-centre-cevians':
    'In the frame with A at the origin and B, C, D as unit vectors, the centres are (1/3)(B+C+D) minus one vertex each; A + (3/4)(M1-A), B + (3/4)(M2-B), C + (3/4)(M3-C) all equal (1/4,1/4,1/4), the centroid, so the three medians meet there and divide each 3:1 from the vertex.',
  'supplement1-tetrahedron-proof-bimedians':
    'With A at the origin and B, C, D as unit vectors, the midpoints of KL, MN and PQ are all (1/4,1/4,1/4), the centroid, so the three segments share this point and it bisects each.',
  'supplement1-tetrahedron-proof-cevian-bimedians':
    'In the frame with A at the origin, the centroid G=(1/4,1/4,1/4) equals A+(3/4)(M1-A) and is the midpoint of KL and of MN, so the three segments meet at G and divide in the ratios 3:1 from A, 1:1, 1:1.',
  'supplement1-prism-proof-planes-side-centres':
    'In the frame A=0, B, C, AA1 the three centres are at height 1/2 and O2-O1=(C-A)/2 and O3-O1=(C-B)/2, so both direction vectors lie in the span of AB and AC, and O1 is not in the plane ABC (its height is 1/2), so the planes are parallel and distinct.',
  'supplement1-pyramid-construct-parallel-sc':
    'Through K in the plane SBC the parallel to SC meets BC at M with BM/BC=BK/BS=2/3 (Thales), so BM:MC=2:1 and M lies on the edge BC; with the base as a unit square this is M=(1,2/3,0).',
  'supplement1-pyramid-construct-parallel-sd':
    'K lies on SB and SD in the plane SBD, so the parallel to SD through K meets BD at M with BM/BD=BK/BS=2/3; M lies on the diagonal BD of the base, inside the face ABCD.',
  'supplement1-cube-construct-parallel-bc1':
    'BC1 is parallel to AD1; in the face AA1D1D the parallel to AD1 through the midpoint K of AA1 is the midline of triangle AA1D1 and meets A1D1 at its midpoint M.',
  'supplement1-cube-construct-projection-centre':
    'With A at the origin O=(2,2,2); the direction AB is the x axis and the plane BCC1 is x=4, so the projection is (4,2,2), the centre of the face BB1C1C.',
  'supplement1-cube-construct-projection-face-point':
    'M=(1,0,2) with A at the origin (a=4); shifting along AB to the plane x=4 gives (4,0,2), the midpoint of the edge BB1.',
  'supplement1-cube-construct-projection-vertex':
    'A1=(0,0,4), the direction is AB=(4,0,0), the plane BCC1 is x=4, so the projection is (4,0,4)=B1.',
  'supplement1-cube-construct-projection-outside':
    'B1=(4,0,4), the direction AC1=(4,4,4)~(1,1,1); the line B1+t(1,1,1) meets z=0 at t=-4: (0,-4,0), which lies on the line DA beyond A at the distance a, outside the cube.',
  'supplement1-tetrahedron-construct-parallel-sections':
    'The lines AM and BN are skew (nonzero mixed product). The plane through AM parallel to BN cuts the tetrahedron in a triangle A, M and a point of CD; the plane through BN parallel to AM cuts it in a triangle B, N and a point of AD; the planes have the same two directions AM and BN and do not coincide, so they are parallel. The exact intersection of each plane with the six edges gives exactly three corners.',
  'supplement1-cube-construct-parallel-sections':
    'AC is parallel to A1C1 and BC1 to AD1, so the plane through AC parallel to BC1 is ACD1 and the plane through BC1 parallel to AC is BC1A1; they have the same directions and A is not in the second, so they are parallel; each cuts the cube in a triangle.',
  'supplement1-prism-construct-section-pentagon':
    'Exact intersection of the plane KLM with the nine edges of the prism in an affine frame: the plane meets five edges (or vertices) at distinct points, so the section is a pentagon.',
  'supplement1-pyramid-construct-section-pentagon':
    'Exact intersection of the plane KLM with the eight edges of the pyramid in an affine frame: the plane meets five distinct edges, so the section is a pentagon.',
  'supplement1-box-construct-section-hexagon':
    'Exact intersection of the plane KLM with the twelve edges of the box in an affine frame: the plane meets six distinct edges, so the section is a hexagon.',
  'supplement1-cube-polyhedron-kind-face-centres':
    'Exact check with the Gram matrix of the cube: the convex hull of the six centres has 8 triangular faces, every vertex has degree 4 and all 12 edges have the same squared length 18, so it is a regular octahedron.',
  'supplement1-cube-polyhedron-volume-face-centres':
    'The octahedron of the face centres of a cube with edge a is two square pyramids: the square through the centres of four side faces has diagonal a, area a^2/2, and each pyramid has height a/2, so V=2*(1/3)*(a^2/2)*(a/2)=a^3/6=36.',
  'supplement1-box-polyhedron-kind-face-centres':
    'Exact check with the Gram matrix of the box: the hull of the six centres has 8 triangular faces and all degrees 4, but the squared edge lengths are 13, 20 and 25 (not all equal), so it is an octahedron that is not regular.',
  'supplement1-box-polyhedron-volume-face-centres':
    'The octahedron of the face centres of a box is two pyramids over the rhombus through the centres of the four side faces, which has diagonals a and b (area ab/2=12) and each pyramid has height c/2=4, so V=2*(1/3)*12*4=32.',
  'supplement1-tetrahedron-polyhedron-kind-edge-midpoints':
    'Exact check with the Gram matrix of the tetrahedron: the hull of the six midpoints has 8 triangular faces, every vertex has degree 4 and all 12 edges have squared length 9 (midlines of faces), so it is a regular octahedron.',
  'supplement1-tetrahedron-polyhedron-surface-edge-midpoints':
    'The eight faces are equilateral triangles with side 3 (midlines of the faces of a tetrahedron with edge 6), each of area 9*sqrt(3)/4, so S=8*9*sqrt(3)/4=18*sqrt(3).',
  'supplement1-cube-polyhedron-kind-diagonal-tetrahedron':
    'Exact check with the Gram matrix of the cube: the hull of A, C, B1, D1 has 4 triangular faces and all six edges are face diagonals with the same squared length 2a^2=32, so it is a regular tetrahedron.',
  'supplement1-box-polyhedron-kind-pyramid-c1':
    'Exact check with the Gram matrix of the box: the hull of A, B, C, D, C1 has one quadrilateral face ABCD (a rectangle 4 by 3) and four triangular ones meeting at C1, so it is a quadrilateral pyramid; CC1 is perpendicular to the base.',
  'supplement1-box-polyhedron-volume-pyramid-c1':
    'The base ABCD is a rectangle 4 by 3 (area 12) and CC1 = 5 is perpendicular to it, so V = 1/3 * 12 * 5 = 20.',
  'supplement1-box-polyhedron-kind-triangular-prism':
    'Exact check with the Gram matrix of the box: the hull of A, B, D, A1, B1, D1 has two triangular faces (ABD and A1B1D1, right scalene triangles with sides 3, 4, 5) and three quadrilaterals; the lateral edges AA1, BB1, DD1 are equal, parallel and perpendicular to the base, so it is a right triangular prism.',
  'supplement1-prism-polyhedron-kind-midpoints':
    'Exact check with the Gram matrix of the prism: the bases KLM and NPQ are equilateral triangles with squared side 9 (midlines of the base), and the lateral edges KN, LP, MQ are equal to AA1, parallel to each other and perpendicular to the base, so it is a regular triangular prism.',
  'supplement1-prism-polyhedron-volume-midpoints':
    'The base is an equilateral triangle with side 3 (area 9*sqrt(3)/4) and the height is the lateral edge 6, so V=9*sqrt(3)/4*6=27*sqrt(3)/2.',
  'school-pyramid4-diagonals-perpendicular': 'The base is a square; with AB and AD as vectors, AC·BD = (AB+AD)·(AD-AB) = |AD|²-|AB|² = 0.',
  'school-pyramid4-diagonal-plane-perpendicular':
    'AC is perpendicular to BD (square) and to the height SO, with SO and BD meeting at O in the plane SBD; so AC is perpendicular to that plane.',
  'school-pyramid4-axial-plane-perpendicular':
    'The height SO lies in the plane SAC and is perpendicular to the base ABC, so the planes are perpendicular.',
  'school-cube-corner-volume-ratio':
    'With the cube edge as unit, V(ABDA1)=1/6 and V(APQR)=(1/2)^3*1/6=1/48, so the remainder is 1/6-1/48=7/48 and the ratio is 1/7.',
};

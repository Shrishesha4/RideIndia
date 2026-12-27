// Landmarks, in metres from the map origin (x east, z south). face = which way the front looks, clockwise from north. The worker clears mapped blocks inside `clear` metres; `posts` are solid circles [right, forward, radius].
export const SITES = [
  { id: 'kapali', kind: 'gopuram', name: 'Kapaleeshwarar Temple', x: -996, z: 1837, face: 90, args: [19, 13, 7, 37], clear: 11, posts: [[-6, 0, 4.5], [6, 0, 4.5]] },
  { id: 'partha', kind: 'gopuram', name: 'Parthasarathy Temple', x: -296, z: -389, face: 90, args: [16, 11, 5, 27], clear: 12, posts: [[-5, 0, 4], [5, 0, 4]] },
  { id: 'vadapalani', kind: 'gopuram', name: 'Vadapalani Murugan Temple', x: -7308, z: -264, face: 90, args: [18, 12, 7, 36], clear: 14, posts: [[-6, 0, 4.5], [6, 0, 4.5]] },
  { id: 'vedapuri', kind: 'gopuram', name: 'Vedapureeswarar Temple', x: -49305, z: 122640, face: 90, args: [15, 10, 5, 23], clear: 12, posts: [[-5, 0, 3.6], [5, 0, 3.6]] },
  { id: 'lighthouse', kind: 'lighthouse', name: 'Marina Lighthouse', x: -18, z: 1179, face: 60, args: [], clear: 9, posts: [[0, 0, 7], [5, 9, 7]] },
  { id: 'central', kind: 'central', name: 'Chennai Central', x: -430, z: -3537, face: 180, args: [], clear: 24, posts: Array.from({ length: 11 }, (_, i) => [-50 + i * 10, 0, 10]) },
  { id: 'shore', kind: 'shore', name: 'Shore Temple', x: -8858, z: 47957, face: 90, args: [], clear: 24, posts: [[0, 0, 7], [0, -13, 4.5]] },
  { id: 'matri', kind: 'matrimandir', name: 'Matrimandir', x: -51372, z: 115206, face: 0, args: [], clear: 45, posts: [[0, 0, 17]] },
  { id: 'santhome', kind: 'church', name: 'San Thome Basilica', x: -196, z: 1837, face: 270, args: [16, 48, 47], clear: 22, posts: [[0, 0, 9], [0, -14, 9], [0, -28, 9]] },
  { id: 'gandhi', kind: 'gandhi', name: 'Gandhi Statue, Promenade', x: -48604, z: 123289, face: 270, args: [], clear: 8, posts: [[0, 0, 2.4]] },
];

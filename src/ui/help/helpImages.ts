import { appLocale } from '../../i18n/locale';
import ru0 from './assets/figure.webp';
import en0 from './assets/en/figure.webp';
import ru1 from './assets/midpoint.webp';
import en1 from './assets/en/midpoint.webp';
import ru2 from './assets/task-picker.webp';
import en2 from './assets/en/task-picker.webp';
import ru3 from './assets/solution.webp';
import en3 from './assets/en/solution.webp';
import ru4 from './assets/walkthrough.webp';
import en4 from './assets/en/walkthrough.webp';
import ru5 from './assets/save.webp';
import en5 from './assets/en/save.webp';
import ru6 from './assets/result.webp';
import en6 from './assets/en/result.webp';
import ru7 from './assets/midpoint-result.webp';
import en7 from './assets/en/midpoint-result.webp';
import ru8 from './assets/view-figure.webp';
import en8 from './assets/en/view-figure.webp';
import ru9 from './assets/view-net.webp';
import en9 from './assets/en/view-net.webp';
import ru10 from './assets/view-projection.webp';
import en10 from './assets/en/view-projection.webp';
import ru11 from './assets/view-sketch.webp';
import en11 from './assets/en/view-sketch.webp';
import ru12 from './assets/transfer.webp';
import en12 from './assets/en/transfer.webp';
import ru13 from './assets/task.webp';
import en13 from './assets/en/task.webp';

/** Real interface crops are bundled in both languages for offline help. */
export function helpImages() {
  return appLocale() === 'en'
    ? {
        figureImage: en0,
        midpointImage: en1,
        taskImage: en2,
        solutionImage: en3,
        walkthroughImage: en4,
        saveImage: en5,
        resultImage: en6,
        midpointResultImage: en7,
        figureView: en8,
        netView: en9,
        projectionView: en10,
        sketchView: en11,
        transferImage: en12,
        completedTaskImage: en13,
      }
    : {
        figureImage: ru0,
        midpointImage: ru1,
        taskImage: ru2,
        solutionImage: ru3,
        walkthroughImage: ru4,
        saveImage: ru5,
        resultImage: ru6,
        midpointResultImage: ru7,
        figureView: ru8,
        netView: ru9,
        projectionView: ru10,
        sketchView: ru11,
        transferImage: ru12,
        completedTaskImage: ru13,
      };
}

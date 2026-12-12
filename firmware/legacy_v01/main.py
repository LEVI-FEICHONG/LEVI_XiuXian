"""Start the direct-view Cyber Fish prototype on power-up."""

from cultivation import Cultivation
from fish_animation_test import run

progress = Cultivation()
print("CYBER FISH: cultivation points=%s realm=%s" % (progress.points, progress.realm))
run(overlay=progress)

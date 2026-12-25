package app.jikan.tv

import android.app.Application
import app.jikan.tv.net.Http
import app.jikan.tv.playback.SwitchIntel
import app.jikan.tv.storage.Store
import app.jikan.tv.ui.ImageLoader

class JikanTvApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Store.init(this)
        Http.init(this)
        ImageLoader.init(this)
        SwitchIntel.load(Store.switchIntel)
        SwitchIntel.persist = { Store.switchIntel = it }
    }
}

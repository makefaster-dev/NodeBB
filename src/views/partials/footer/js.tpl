<script defer src="{relative_path}/assets/nodebb.min.js?{config.cache-buster}"></script>

{{{each scripts}}}
<script defer type="text/javascript" src="{scripts.src}"></script>
{{{end}}}

<script>
    // Icon class styles and the translation bundle are not needed for first
    // paint; load them once the document is parsed so they never compete with
    // the content on the critical path. The translation bundle merges into
    // window._i18n (see meta/languages), so load order does not matter.
    (function () {
        function loadDeferredAssets() {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = "{relative_path}/assets/client{{{if bootswatchSkin}}}-{bootswatchSkin}{{{end}}}{{{ if (languageDirection=="rtl") }}}-rtl{{{ end }}}-icons.css?{config.cache-buster}";
            document.head.appendChild(link);

            var script = document.createElement('script');
            script.src = "{relative_path}/assets/language/{config.userLang}/client.min.js?{config.cache-buster}";
            document.head.appendChild(script);
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', loadDeferredAssets);
        } else {
            loadDeferredAssets();
        }
    }());

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', prepareFooter);
    } else {
        prepareFooter();
    }

    function prepareFooter() {
        {{{ if useCustomJS }}}
        {{customJS}}
        {{{ end }}}

        $(document).ready(function () {
            app.coldLoad();
        });
    }
</script>
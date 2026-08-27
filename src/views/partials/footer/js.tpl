<script defer src="{relative_path}/assets/language/{config.userLang}/client.min.js?{config.cache-buster}"></script>
<script defer src="{relative_path}/assets/nodebb.min.js?{config.cache-buster}"></script>

{{{each scripts}}}
<script defer type="text/javascript" src="{scripts.src}"></script>
{{{end}}}

<script>
    // Icon class styles are enhancement-only; load them once the document is
    // parsed so first paint never waits on the icon catalog.
    (function () {
        function loadIconStyles() {
            var link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = "{relative_path}/assets/client{{{if bootswatchSkin}}}-{bootswatchSkin}{{{end}}}{{{ if (languageDirection=="rtl") }}}-rtl{{{ end }}}-icons.css?{config.cache-buster}";
            document.head.appendChild(link);
        }
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', loadIconStyles);
        } else {
            loadIconStyles();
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
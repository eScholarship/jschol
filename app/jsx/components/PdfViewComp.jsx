// ##### PDF View Component ##### //

import React from 'react'
import ScrollingAnchorComp from "../components/ScrollingAnchorComp.jsx"
import { Document, Page, pdfjs } from 'react-pdf';
import Breakpoints from '../../js/breakpoints.json'
import 'react-pdf/dist/esm/Page/AnnotationLayer.css';
import 'react-pdf/dist/esm/Page/TextLayer.css';
import Spinner from '../components/Spinner.jsx';


// TODO:
// use worker shipped with react-pdf: https://www.npmjs.com/package/react-pdf#configure-pdfjs-worker
pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.js`;

// only fetch the byte ranges needed for rendered pages instead of downloading the whole file
// defined once so <Document> doesn't reload on re-render
const PDF_OPTIONS = { disableAutoFetch: true, disableStream: true }

// how far outside the viewport (above/below) pages are kept rendered
const RENDER_MARGIN = "200% 0px"

// const H_SERVER = 'https://hypothes.is'

// class HypothesisClient extends React.Component {
//   // Re-initialize on back button
//   componentDidMount() {

//     let oldHypothesisDestroyed = false

//     // Wait for pdf.js to initialize before loading Hypothesis
//     let timeout = 0
//     this.pdfWatch = setInterval(()=>{

//       // Get rid of existing Hypothesis that might have been loaded by the
//       // browser extension, because it won't figure out we've got pdf.js here
//       // since we load it late.
//       if (!oldHypothesisDestroyed && this.destroyHypothesis()) {
//         oldHypothesisDestroyed = true
//         timeout = 800
//       }

//       let page = document.querySelectorAll('#pdfjs-viewer .page')
//       if (!page || page.length == 0)
//         return

//       clearInterval(this.pdfWatch)
//       this.pdfWatch = null

//       setTimeout(()=>{
//         // Install Hypothesis for current URL
//         var embedScriptEl = document.createElement('script')
//         window.hypothesisConfig = function () {
//           return {
//             //constructor: Annotator.Sidebar,
//             app: 'https://hypothes.is/app.html'
//           }
//         }
//         //embedScriptEl.src = "/hypoth/build/boot.js"
//         embedScriptEl.src = H_SERVER + '/embed.js'
//         console.log("Installing Hypothesis.")
//         document.head.appendChild(embedScriptEl)
//       }, timeout)
//     }, 200)
//   }

//   destroyHypothesis() {
//     const annotatorLink = document.querySelector(
//       'link[type="application/annotator+html"]'
//     );

//     if (annotatorLink) {
//       console.log("Destroying Hypothesis.")

//       // Dispatch a 'destroy' event which is handled by the code in
//       // annotator/main.js to remove the client. Timeout below is because
//       // sometimes the annotator link exists before the client has fully
//       // initialized itself, and sending it a destroy event prior to that
//       // just doesn't work.
//       setTimeout(()=> {
//         var destroyEvent = new Event('destroy');
//         annotatorLink.dispatchEvent(destroyEvent);

//         // The browser extension overrides all settings. Get rid of them.
//         const settingsElements = document.querySelectorAll('script.js-hypothesis-config');
//         for (let i = 0; i < settingsElements.length; i++)
//           settingsElements[i].remove()
//       }, 500)

//       return true
//     }
//     else
//       return false
//   }

//   // Close out when disappearing
//   componentWillUnmount() {
//     if (this.pdfWatch) {
//       clearInterval(this.pdfWatch)
//       this.pdfWatch = null
//     }
//     this.destroyHypothesis()
//   }

//   render = () =>
//     <div id="hypothesis-placeholder"/>
// }

class PdfViewComp extends React.Component {
  pageRefs = []

  state = {
    numPages: null,
    pageRatio: null,          // height/width of the first page, used to size placeholders
    visiblePages: new Set(),  // indexes of pages near the viewport, the only ones rendered
  }

  componentDidMount() {
    // lazy load pages, otherwise large PDFs create a canvas per page and exhaust memory
    this.observer = new IntersectionObserver(entries => {
      const visiblePages = new Set(this.state.visiblePages)
      entries.forEach(({ target, isIntersecting }) => {
        const index = Number(target.dataset.index)
        isIntersecting ? visiblePages.add(index) : visiblePages.delete(index)
      })
      this.setState({ visiblePages })
    }, { rootMargin: RENDER_MARGIN })
  }

  onLoadSuccess = pdf => {
    pdf.getPage(1).then(page => {
      const { width, height } = page.getViewport({ scale: 1 })
      // ensure that scrolling happens AFTER document has loaded
      this.setState({ numPages: pdf.numPages, pageRatio: height / width }, () => {
        this.scrollToPageNum()
      })
    })
  }

  // respond to pageNum updates coming from parent props (user clicks toc item or hash changes)
  componentDidUpdate(prevProps) {
    if (prevProps.pageNum !== this.props.pageNum) {
      this.scrollToPageNum()
    }
  }

  scrollToPageNum = () => {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout)
  
    const pageRef = this.pageRefs?.[this.props.pageNum - 1]
    if (pageRef) {
      this.scrollTimeout = setTimeout(() => {
        pageRef.scrollIntoView({ behavior: "smooth" })
      }, 200)
    }
  }
  
  componentWillUnmount() {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout)
    this.observer?.disconnect()
  }

  setPageRef = (index, el) => {
    this.pageRefs[index] = el
    if (el) this.observer?.observe(el)
  }
  

  renderViewLink = (viewUrl, className, label) => (
    <a
      href={viewUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={this.props.download_restricted ? e => { 
        e.preventDefault()
        alert(`Download restricted until ${this.props.download_restricted}`)
      } : undefined}
    >
      {label}
    </a>
  )

  // Make a best effort to avoid re-initting pdf.js, which loses page context
  shouldComponentUpdate(nextProps, nextState) {
    return (
      this.props.url !== nextProps.url ||
      // we want the component to re-render if there's state changes (numPages, visiblePages)
      this.state !== nextState ||
      this.props.containerWidth !== nextProps.containerWidth ||
      this.props.pageNum !== nextProps.pageNum
    )
  }

  render() {
    const { numPages, pageRatio, visiblePages } = this.state
    const { url, content_key, preview_key, viewerRef, containerWidth } = this.props
    const separator = url.indexOf("?") >= 0 ? "&" : "?"

    const fileUrl =
      url.replace(".pdf", `_noSplash_${content_key}.pdf`) +
      (preview_key ? `${separator}preview_key=${preview_key}` : "")

    const downloadUrl = 
      `${url}${preview_key ? `${separator}preview_key=${preview_key}` : ""}`

    const viewUrl = `${url}${separator}v=lg${preview_key ? `&preview_key=${preview_key}` : ""}`

    return (
      <details className="c-togglecontent" open>
        <ScrollingAnchorComp name="article_main" />
        <summary>Main Content</summary>
        <div className="c-pdfview">
          {this.renderViewLink(viewUrl, "c-pdfview__button-download", "Download PDF to View")}
          {this.renderViewLink(viewUrl, "c-pdfview__button-view", "Open PDF in new tab")}
        </div>

        {!this.props.download_restricted && (
          <div className="c-pdfview__accessibility">
            For improved accessibility of PDF content,{" "}
            <a href={downloadUrl}>download the file</a> to your device.
          </div>
        )}

        <div className="c-pdfview__viewer" ref={viewerRef}>
          <Document 
            file={fileUrl}
            options={PDF_OPTIONS}
            onLoadSuccess={this.onLoadSuccess}
            loading={<Spinner />}
            error={<b>Failed to load PDF file. If you recently published or updated this item, please wait up to 30 minutes for the PDF to appear here.</b>}
          >
            {Array.from(new Array(numPages), (_el, index) => (
              <div
                key={`page_${index + 1}`}
                className="c-pdfview__page"
                data-index={index}
                ref={el => this.setPageRef(index, el)}
                // reserve space (including while a page is still loading) so scroll positions stay stable
                style={{ minHeight: containerWidth * pageRatio }}
              >
                {visiblePages.has(index) && (
                  <Page
                    pageNumber={index + 1}
                    width={containerWidth} // resize observed width
                  />
                )}
              </div>
            ))}
          </Document>
        </div>

        {/* {this.props.commenting_ok && <HypothesisClient />} */}
      </details>
    )
  }
}

export default PdfViewComp;
